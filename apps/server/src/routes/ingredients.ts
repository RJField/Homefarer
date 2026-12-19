import {
  addIngredientCategorySchema, answerStaplesSchema, categoryKey, staplesIn, translateBaseStaples, unansweredNames,
  type StaplesToConfirm,
} from "@homefarer/shared";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";

import { loadAccess, visibleTo } from "../access";
import { aiForViewer } from "../ai/household";
import { aiFailure } from "../ai/provider";
import { aiStapleSort } from "../ai/staple-sort";
import type { AppEnv } from "../app";
import type { Db } from "../db";
import { asUser } from "../db/request";
import { householdIngredient, member, recipe, recipeIngredient } from "../db/schema";
import { notify } from "../live";

/** Most rows on one "staples in this recipe" sheet; the rest come up next time. */
const MAX_ROWS = { recipe: 40, review: 25 };

const capitalized = (name: string) => name.charAt(0).toUpperCase() + name.slice(1);

function householdOf(viewer: AppEnv["Variables"]["viewer"]): string | undefined {
  return [...viewer.memberships.keys()][0];
}

/** A household's ingredient categories, such as its staples, by name. */
export async function householdCategories(db: Db, householdId: string) {
  return db
    .select({ key: householdIngredient.key, name: householdIngredient.name, category: householdIngredient.category })
    .from(householdIngredient)
    .where(eq(householdIngredient.householdId, householdId))
    .orderBy(asc(householdIngredient.name));
}

/**
 * When the recipe language changes, the base staples the household still
 * keeps are swapped for the same items in the new language, so they match
 * the recipes it imports from now on. Staples it added itself stay as they are.
 */
export async function translateStaples(db: Db, householdId: string, userId: string, from: string | null, to: string | null) {
  const staples = (await householdCategories(db, householdId)).filter((e) => e.category === "staple");
  const swaps = translateBaseStaples(staples.map((e) => e.key), from, to);
  if (swaps.length === 0) return;
  await db
    .delete(householdIngredient)
    .where(and(eq(householdIngredient.householdId, householdId), inArray(householdIngredient.key, swaps.map(([key]) => key))));
  await db
    .insert(householdIngredient)
    .values(swaps.map(([, name]) => ({ householdId, key: categoryKey(name), name, category: "staple" as const, addedBy: userId })))
    .onConflictDoUpdate({
      target: [householdIngredient.householdId, householdIngredient.key],
      set: { category: "staple", addedBy: userId },
    });
  await tellHousehold(db, householdId);
}

async function tellHousehold(db: Db, householdId: string) {
  const rows = await db.select({ userId: member.userId }).from(member).where(eq(member.organizationId, householdId));
  notify(rows.map((r) => r.userId), { type: "staples" });
}

/**
 * Ingredient categories: what the household says about an ingredient once,
 * for every recipe. "staple": always kept at home, left off the grocery list,
 * and checked in the weekly check-in. "not_staple": asked about and said no,
 * so not asked again. Everyone in the household sees them; only the owner
 * adds or removes one.
 */
export const ingredients = new Hono<AppEnv>()
  .get("/", async (c) => {
    const { db, viewer } = c.var;
    const householdId = householdOf(viewer);
    return c.json(householdId ? await householdCategories(db, householdId) : []);
  })

  .post("/", async (c) => {
    const { db, viewer } = c.var;
    const householdId = householdOf(viewer);
    if (!householdId) return c.json({ error: "Set up a household first" }, 404);
    if (viewer.memberships.get(householdId) !== "owner") return c.json({ error: "Only the adult who runs the household can change staples" }, 403);
    const input = addIngredientCategorySchema.safeParse(await c.req.json().catch(() => undefined));
    if (!input.success) return c.json({ error: "Name one or more ingredients" }, 400);
    const byKey = new Map(input.data.names.map((n) => [categoryKey(n), capitalized(n)]));
    byKey.delete("");
    if (byKey.size === 0) return c.json({ error: "Name one or more ingredients" }, 400);
    await db
      .insert(householdIngredient)
      .values([...byKey].map(([key, name]) => ({ householdId, key, name, category: input.data.category, addedBy: viewer.userId })))
      .onConflictDoUpdate({
        target: [householdIngredient.householdId, householdIngredient.key],
        set: { category: sql`excluded.category`, addedBy: viewer.userId },
      });
    await tellHousehold(db, householdId);
    return c.json(await householdCategories(db, householdId), 201);
  })

  /**
   * The "staples in this recipe" sheet: the recipe's ingredients the household
   * hasn't answered for yet. Without recipeId, every recipe the person can see
   * (the one-time review in the Staples tab). With AI on, it pre-fills the
   * answers it's sure of; ai=0 skips that, for just counting what's left. Runs outside a request transaction, since it may
   * wait on the AI.
   */
  .get("/to-confirm", async (c) => {
    const { viewer } = c.var;
    const recipeId = c.req.query("recipeId");
    if (recipeId !== undefined && !z.uuid().safeParse(recipeId).success) return c.json({ error: "Not found" }, 404);
    const householdId = householdOf(viewer);
    const canAnswer = !!householdId && viewer.memberships.get(householdId) === "owner";
    const found = await asUser(viewer.userId, async (db) => {
      let names: string[];
      if (recipeId) {
        const r = await db.query.recipe.findFirst({ where: eq(recipe.id, recipeId) });
        if (!r || !(await loadAccess(db, viewer, "recipe", r)).view) return null;
        const rows = await db
          .select({ name: recipeIngredient.name })
          .from(recipeIngredient)
          .where(eq(recipeIngredient.recipeId, r.id))
          .orderBy(asc(recipeIngredient.position));
        names = rows.map((i) => i.name);
      } else {
        const rows = await db
          .select({ name: recipeIngredient.name })
          .from(recipeIngredient)
          .innerJoin(recipe, eq(recipe.id, recipeIngredient.recipeId))
          .where(visibleTo(db, viewer, "recipe", recipe))
          .orderBy(asc(recipe.createdAt), asc(recipeIngredient.position));
        names = rows.map((i) => i.name);
      }
      const entries = householdId ? await householdCategories(db, householdId) : [];
      const ai = canAnswer && c.req.query("ai") !== "0" ? await aiForViewer(db, viewer) : null;
      return { names, entries, ai };
    });
    if (!found) return c.json({ error: "Not found" }, 404);

    const { names, entries, ai } = found;
    const unanswered = canAnswer ? unansweredNames(entries, names) : [];
    const rows = unanswered.slice(0, recipeId ? MAX_ROWS.recipe : MAX_ROWS.review);
    let picks: Awaited<ReturnType<typeof aiStapleSort>> | null = null;
    if (ai && rows.length > 0) {
      try {
        picks = await aiStapleSort(ai, rows.map((r) => r.name));
      } catch (e) {
        // Without the AI's picks the sheet works as it does with AI off.
        aiFailure(ai, "sorting staples", e);
      }
    }
    const answerFor = (name: string): StaplesToConfirm["rows"][number]["answer"] =>
      !picks ? "not_staple" : picks.staple.has(name) ? "staple" : picks.notStaple.has(name) ? "not_staple" : null;
    const result: StaplesToConfirm = {
      canAnswer,
      known: recipeId ? staplesIn(entries, names) : [],
      rows: rows.map((r) => ({ ...r, answer: answerFor(r.name) })),
      more: unanswered.length - rows.length,
      suggestedWith: picks ? "ai" : "none",
    };
    return c.json(result);
  })

  /** Answers from the sheet: names the household keeps, and names to stop asking about. */
  .post("/answers", async (c) => {
    const { db, viewer } = c.var;
    const householdId = householdOf(viewer);
    if (!householdId) return c.json({ error: "Set up a household first" }, 404);
    if (viewer.memberships.get(householdId) !== "owner") return c.json({ error: "Only the adult who runs the household can change staples" }, 403);
    const input = answerStaplesSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!input.success) return c.json({ error: "Answer for one or more ingredients" }, 400);
    const answers = new Map<string, { name: string; category: "staple" | "not_staple" }>();
    for (const n of input.data.staple) answers.set(categoryKey(n), { name: capitalized(n), category: "staple" });
    // A name in both lists isn't a staple, so nothing is left off the grocery list by mistake.
    for (const n of input.data.notStaple) answers.set(categoryKey(n), { name: capitalized(n), category: "not_staple" });
    answers.delete("");
    if (answers.size === 0) return c.json({ error: "Answer for one or more ingredients" }, 400);
    await db
      .insert(householdIngredient)
      .values([...answers].map(([key, a]) => ({ householdId, key, ...a, addedBy: viewer.userId })))
      .onConflictDoUpdate({
        target: [householdIngredient.householdId, householdIngredient.key],
        set: { category: sql`excluded.category`, addedBy: viewer.userId },
      });
    await tellHousehold(db, householdId);
    return c.json(await householdCategories(db, householdId), 201);
  })

  .delete("/:key", async (c) => {
    const { db, viewer } = c.var;
    const householdId = householdOf(viewer);
    if (!householdId) return c.json({ error: "Not found" }, 404);
    if (viewer.memberships.get(householdId) !== "owner") return c.json({ error: "Only the adult who runs the household can change staples" }, 403);
    const key = decodeURIComponent(c.req.param("key"));
    await db.delete(householdIngredient).where(and(eq(householdIngredient.householdId, householdId), eq(householdIngredient.key, key)));
    await tellHousehold(db, householdId);
    return c.body(null, 204);
  });
