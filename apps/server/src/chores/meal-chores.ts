import { DEFAULT_MEAL_CHORES, mealChoreTitle, MEAL_CHORE_ROLES, type MealChoreRole, type MealChoreSettings } from "@homefarer/shared";
import { and, eq, gte, inArray, isNotNull, lte } from "drizzle-orm";

import { choreChanged, SLOT_TIMES } from "../calendar/sync";
import type { Db } from "../db";
import { systemDb } from "../db/request";
import { chore, householdSetting, mealPlanEntry, member } from "../db/schema";
import { notify } from "../live";

type Meal = typeof mealPlanEntry.$inferSelect;
type Chore = typeof chore.$inferSelect;

/**
 * Cooking as a chore. Every meal on the household's plan has chore slots:
 * one to cook it and, if the household wants, one to clean up after. They
 * are one-off chores linked to the meal, so the Chores tab, statuses,
 * comments and Google Calendar all work for them as for any chore. This file
 * keeps them in step with the plan: made when a meal is planned, moved with
 * it, renamed with it, and removed with it. Meals kept to one person, and
 * meals already past, are left alone.
 *
 * It runs as the server (children plan meals too, but only adults may add
 * chores), always for one household and only from that household's meals.
 */

export async function mealChoresFor(db: Db, householdId: string): Promise<MealChoreSettings> {
  const [row] = await db
    .select({ mealChores: householdSetting.mealChores })
    .from(householdSetting)
    .where(eq(householdSetting.householdId, householdId));
  return row?.mealChores ?? DEFAULT_MEAL_CHORES;
}

/** When the chore is: cooking ends as the meal starts; cleaning up starts as it ends. Times are on the hour or half hour. */
export function mealChoreTime(role: MealChoreRole, slot: Meal["slot"]): string {
  const t = SLOT_TIMES[slot];
  const [h, m] = t.start.split(":").map(Number) as [number, number];
  const start = h * 60 + m;
  const at = role === "cook" ? start - (slot === "dinner" ? 60 : 30) : start + t.minutes;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(Math.floor(at / 60))}:${pad(at % 60)}`;
}

/** Yesterday in UTC, so nobody's today is counted as past whatever their time zone. */
function earliestDay(): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

async function announce(db: Db, householdId: string) {
  const rows = await db.select({ userId: member.userId }).from(member).where(eq(member.organizationId, householdId));
  notify(
    rows.map((r) => r.userId),
    { type: "chores" },
  );
}

/**
 * Brings the chore slots of these meals in step. Meals from other
 * households, past meals and meals not on the household plan get none (and
 * lose the ones they had). Returns whether anything changed.
 */
async function syncMeals(db: Db, householdId: string, meals: Meal[], settings: MealChoreSettings): Promise<boolean> {
  const from = earliestDay();
  const current = meals.filter((m) => m.day >= from);
  if (current.length === 0) return false;
  const existing = await db
    .select()
    .from(chore)
    .where(and(eq(chore.householdId, householdId), inArray(chore.mealId, current.map((m) => m.id))));
  let changed = false;
  for (const meal of current) {
    const onPlan = meal.householdId === householdId && meal.visibility === "household";
    for (const role of MEAL_CHORE_ROLES) {
      const wanted = onPlan && (role === "cook" ? settings.cook : settings.cleanUp);
      const had = existing.find((c) => c.mealId === meal.id && c.mealRole === role);
      const fields = { title: mealChoreTitle(role, meal.slot, meal.title), startDay: meal.day, time: mealChoreTime(role, meal.slot) };
      if (wanted && !had) {
        // Whoever planned the meal cooks it, unless they hand it on. Cleaning up starts with nobody.
        const cook = role === "cook" && (await inHousehold(db, householdId, meal.ownerId)) ? meal.ownerId : null;
        const [row] = await db
          .insert(chore)
          .values({ householdId, ...fields, repeat: null, mealId: meal.id, mealRole: role, assigneeIds: cook ? [cook] : [] })
          .onConflictDoNothing()
          .returning();
        if (row) {
          changed = true;
          if (row.assigneeIds.length) choreChanged(row);
        }
      } else if (wanted && had && (had.title !== fields.title || had.startDay !== fields.startDay || had.time !== fields.time)) {
        const [row] = await db.update(chore).set(fields).where(eq(chore.id, had.id)).returning();
        choreChanged(row!, { before: had });
        changed = true;
      } else if (!wanted && had) {
        await removeChores(db, [had]);
        changed = true;
      }
    }
  }
  return changed;
}

async function inHousehold(db: Db, householdId: string, userId: string): Promise<boolean> {
  const [m] = await db
    .select({ userId: member.userId })
    .from(member)
    .where(and(eq(member.organizationId, householdId), eq(member.userId, userId)));
  return Boolean(m);
}

async function removeChores(db: Db, rows: Chore[]) {
  if (rows.length === 0) return;
  await db.delete(chore).where(inArray(chore.id, rows.map((r) => r.id)));
  for (const r of rows) choreChanged(r, { removed: true });
}

/**
 * Makes sure the household's meals from `from` to `to` have their chore
 * slots, and that chore slots of meals that are gone are removed. Cheap when
 * nothing changed. Called before chores or the plan are read, so households
 * get their cooking chores without anyone having to touch each meal.
 */
export async function ensureMealChores(householdId: string, from: string, to: string): Promise<void> {
  const db = systemDb;
  const start = from > earliestDay() ? from : earliestDay();
  if (start > to) return;
  const settings = await mealChoresFor(db, householdId);
  const meals = await db
    .select()
    .from(mealPlanEntry)
    .where(and(eq(mealPlanEntry.householdId, householdId), gte(mealPlanEntry.day, start), lte(mealPlanEntry.day, to)));
  let changed = await syncMeals(db, householdId, meals, settings);

  // Chore slots whose meal was taken off the plan some other way, or moved out of these days.
  const slots = await db
    .select()
    .from(chore)
    .where(and(eq(chore.householdId, householdId), isNotNull(chore.mealId), gte(chore.startDay, start), lte(chore.startDay, to)));
  const here = new Set(meals.map((m) => m.id));
  const strays = slots.filter((c) => !here.has(c.mealId!));
  if (strays.length) {
    const still = await db.select().from(mealPlanEntry).where(inArray(mealPlanEntry.id, strays.map((c) => c.mealId!)));
    changed = (await syncMeals(db, householdId, still, settings)) || changed;
    const gone = strays.filter((c) => !still.some((m) => m.id === c.mealId));
    await removeChores(db, gone);
    changed ||= gone.length > 0;
  }
  if (changed) await announce(db, householdId);
}

/** After one meal changed: its chore slots follow it. Runs as the server, in the background. */
export async function mealChoresChanged(meal: Meal, opts: { removed?: boolean; before?: Meal }): Promise<void> {
  const db = systemDb;
  const households = [...new Set([meal.householdId, opts.before?.householdId].filter((h): h is string => h !== null && h !== undefined))];
  for (const householdId of households) {
    if (opts.removed) {
      const rows = await db.select().from(chore).where(and(eq(chore.householdId, householdId), eq(chore.mealId, meal.id)));
      await removeChores(db, rows);
      if (rows.length) await announce(db, householdId);
    } else if (await syncMeals(db, householdId, [meal], await mealChoresFor(db, householdId))) {
      await announce(db, householdId);
    }
  }
}
