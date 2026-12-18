import {
  dietGoalsSchema, dietWeek, hasDietGoals, limitStreak, markMealSchema, NO_DIET_GOALS, recipeNutrition, trendWeek,
  type DietGoals, type DietMeal, type MealMark, type RecipeNutrition, type SharedDietGoals,
} from "@homefarer/shared";
import { and, asc, eq, gte, inArray, lte, ne } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";

import { visibleTo } from "../access";
import type { AppEnv } from "../app";
import type { Db } from "../db";
import { dietGoal, dietMealMark, mealPlanEntry, member, recipe, recipeIngredient, user } from "../db/schema";

type Viewer = AppEnv["Variables"]["viewer"];

/**
 * The Kitchen's Health tab: a person's diet goals, their own treat and
 * skipped marks on meals, and their week of planned meals measured against
 * the goals. Everything is worked out here from the plan with plain rules
 * (see nutrition.ts and diet-week.ts in @homefarer/shared), never sent to an
 * AI. Goals are private unless the person shares them with their household;
 * marks are always private.
 */

function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** The Monday on or before a day. */
function monday(day: string): string {
  const wd = new Date(`${day}T00:00:00Z`).getUTCDay();
  return addDays(day, -((wd + 6) % 7));
}

async function goalsOf(db: Db, userId: string): Promise<DietGoals | null> {
  const [row] = await db.select({ goals: dietGoal.goals }).from(dietGoal).where(eq(dietGoal.userId, userId));
  if (!row) return null;
  // Saved by an older version? Fill in anything new from the defaults.
  const parsed = dietGoalsSchema.safeParse({ ...NO_DIET_GOALS, ...row.goals });
  return parsed.success ? parsed.data : null;
}

/**
 * The planned meals from `from` to `to` that this person eats (the ones they
 * can see: the household's, their own, and ones shared with them), each with
 * one serving's estimate from a recipe they can open, and their own mark.
 */
export async function dietMeals(db: Db, viewer: Viewer, from: string, to: string): Promise<DietMeal[]> {
  const entries = await db
    .select()
    .from(mealPlanEntry)
    .where(and(visibleTo(db, viewer, "meal_plan", mealPlanEntry), gte(mealPlanEntry.day, from), lte(mealPlanEntry.day, to)))
    .orderBy(asc(mealPlanEntry.day), asc(mealPlanEntry.createdAt));
  if (!entries.length) return [];

  const ids = [...new Set(entries.map((e) => e.recipeId).filter((id): id is string => id !== null))];
  const recipes = ids.length
    ? await db
        .select({ id: recipe.id, tags: recipe.tags, servings: recipe.servings })
        .from(recipe)
        .where(and(inArray(recipe.id, ids), visibleTo(db, viewer, "recipe", recipe)))
    : [];
  const ings = recipes.length
    ? await db
        .select({ recipeId: recipeIngredient.recipeId, quantity: recipeIngredient.quantity, unit: recipeIngredient.unit, name: recipeIngredient.name })
        .from(recipeIngredient)
        .where(inArray(recipeIngredient.recipeId, recipes.map((r) => r.id)))
        .orderBy(asc(recipeIngredient.position))
    : [];
  const nutrition = new Map<string, { tags: string[]; n: RecipeNutrition }>();
  for (const r of recipes) {
    const mine = ings.filter((i) => i.recipeId === r.id);
    nutrition.set(r.id, { tags: r.tags, n: recipeNutrition(mine, r.servings) });
  }

  const marks = await db
    .select({ mealId: dietMealMark.mealId, mark: dietMealMark.mark })
    .from(dietMealMark)
    .where(and(eq(dietMealMark.userId, viewer.userId), inArray(dietMealMark.mealId, entries.map((e) => e.id))));
  const markOf = new Map(marks.map((m) => [m.mealId, m.mark]));

  return entries.map((e) => {
    const r = e.recipeId ? nutrition.get(e.recipeId) : undefined;
    return {
      id: e.id, day: e.day, slot: e.slot, title: e.title, tags: r?.tags ?? [],
      nutrition: r && r.n.ingredients.length ? r.n : null,
      mark: markOf.get(e.id) ?? null,
    };
  });
}

/** Household members who share their goals, without the viewer. */
async function sharedGoals(db: Db, viewer: Viewer): Promise<SharedDietGoals[]> {
  const households = [...viewer.memberships.keys()];
  if (!households.length) return [];
  const rows = await db
    .selectDistinct({ userId: dietGoal.userId, name: user.name, goals: dietGoal.goals })
    .from(dietGoal)
    .innerJoin(user, eq(user.id, dietGoal.userId))
    .innerJoin(member, eq(member.userId, dietGoal.userId))
    .where(and(eq(dietGoal.shared, true), inArray(member.organizationId, households), ne(dietGoal.userId, viewer.userId)))
    .orderBy(asc(user.name));
  return rows.flatMap((r) => {
    const goals = dietGoalsSchema.safeParse({ ...NO_DIET_GOALS, ...r.goals });
    return goals.success && hasDietGoals(goals.data) ? [{ userId: r.userId, name: r.name, goals: goals.data }] : [];
  });
}

export const health = new Hono<AppEnv>()
  /** Your goals, or none yet. */
  .get("/goals", async (c) => {
    const { db, viewer } = c.var;
    const goals = await goalsOf(db, viewer.userId);
    return c.json({ goals: goals ?? NO_DIET_GOALS, hasGoals: goals !== null });
  })

  /** Set your goals. Replaces what was there. */
  .put("/goals", async (c) => {
    const { db, viewer } = c.var;
    const input = dietGoalsSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!input.success) return c.json({ error: "Those goals don't look right", issues: z.treeifyError(input.error) }, 400);
    const goals = input.data;
    const shared = goals.share === "household";
    await db
      .insert(dietGoal)
      .values({ userId: viewer.userId, goals, shared })
      .onConflictDoUpdate({ target: dietGoal.userId, set: { goals, shared, updatedAt: new Date() } });
    return c.json({ goals, hasGoals: true });
  })

  /** Forget your goals. */
  .delete("/goals", async (c) => {
    const { db, viewer } = c.var;
    await db.delete(dietGoal).where(eq(dietGoal.userId, viewer.userId));
    return c.json({ goals: NO_DIET_GOALS, hasGoals: false });
  })

  /** Your 7 days from `from` (a Monday by default) against your goals, and the goals the family shares. */
  .get("/week", async (c) => {
    const { db, viewer } = c.var;
    const day = z.iso.date().safeParse(c.req.query("from"));
    if (!day.success) return c.json({ error: "Give from as a date" }, 400);
    const from = day.data;
    const [meals, saved, family] = await Promise.all([
      dietMeals(db, viewer, from, addDays(from, 6)),
      goalsOf(db, viewer.userId),
      sharedGoals(db, viewer),
    ]);
    const goals = saved ?? NO_DIET_GOALS;
    return c.json({ week: dietWeek(from, meals, goals), goals, hasGoals: saved !== null, family });
  })

  /**
   * The `weeks` weeks (default 8, at most 26) up to the one with `to` in it,
   * oldest first, against today's goals, and how many in a row kept every limit.
   */
  .get("/trend", async (c) => {
    const { db, viewer } = c.var;
    const to = z.iso.date().safeParse(c.req.query("to"));
    if (!to.success) return c.json({ error: "Give to as a date" }, 400);
    const count = z.coerce.number().int().min(1).max(26).catch(8).parse(c.req.query("weeks") ?? 8);
    const last = monday(to.data);
    const first = addDays(last, -7 * (count - 1));
    const [meals, saved] = await Promise.all([dietMeals(db, viewer, first, addDays(last, 6)), goalsOf(db, viewer.userId)]);
    const goals = saved ?? NO_DIET_GOALS;
    const weeks = Array.from({ length: count }, (_, i) => {
      const from = addDays(first, 7 * i);
      const end = addDays(from, 6);
      return trendWeek(dietWeek(from, meals.filter((m) => m.day >= from && m.day <= end), goals));
    });
    return c.json({ weeks, streak: limitStreak(weeks) });
  })

  /** Mark a meal you eat as a treat or skipped, or clear the mark (null). Only you see it. */
  .put("/marks/:mealId", async (c) => {
    const { db, viewer } = c.var;
    const mealId = c.req.param("mealId");
    const input = markMealSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!z.uuid().safeParse(mealId).success || !input.success) return c.json({ error: "Give mark as treat, skipped or null" }, 400);
    const [meal] = await db
      .select({ id: mealPlanEntry.id })
      .from(mealPlanEntry)
      .where(and(eq(mealPlanEntry.id, mealId), visibleTo(db, viewer, "meal_plan", mealPlanEntry)));
    if (!meal) return c.json({ error: "Not found" }, 404);
    const mark: MealMark | null = input.data.mark;
    if (mark === null) {
      await db.delete(dietMealMark).where(and(eq(dietMealMark.userId, viewer.userId), eq(dietMealMark.mealId, mealId)));
    } else {
      await db
        .insert(dietMealMark)
        .values({ userId: viewer.userId, mealId, mark })
        .onConflictDoUpdate({ target: [dietMealMark.userId, dietMealMark.mealId], set: { mark, createdAt: new Date() } });
    }
    return c.json({ mealId, mark });
  });
