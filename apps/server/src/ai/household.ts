import { ALL_MEAL_TIMES, DEFAULT_PLAN_CYCLE, type MealTimes, type PlanCycle } from "@homefarer/shared";
import { eq, inArray } from "drizzle-orm";

import type { AppEnv } from "../app";
import type { Db } from "../db";
import { householdSetting } from "../db/schema";
import { managedAi } from "./current";
import { aiFromRow, householdAiRow } from "./sources";
import { limitedFor } from "./limit";
import type { Ai } from "./provider";

type Viewer = AppEnv["Variables"]["viewer"];

/** Whether each household lets the app use AI. On unless the owner turned it off. */
export async function aiEnabledFor(db: Db, householdIds: string[]): Promise<Map<string, boolean>> {
  const result = new Map(householdIds.map((id) => [id, true]));
  if (householdIds.length === 0) return result;
  const rows = await db
    .select({ householdId: householdSetting.householdId, aiEnabled: householdSetting.aiEnabled })
    .from(householdSetting)
    .where(inArray(householdSetting.householdId, householdIds));
  for (const r of rows) result.set(r.householdId, r.aiEnabled);
  return result;
}

/** Whether each household lets the Home assistant look through recipes. On unless the owner turned it off. */
export async function aiRecipesFor(db: Db, householdIds: string[]): Promise<Map<string, boolean>> {
  const result = new Map(householdIds.map((id) => [id, true]));
  if (householdIds.length === 0) return result;
  const rows = await db
    .select({ householdId: householdSetting.householdId, aiRecipes: householdSetting.aiRecipes })
    .from(householdSetting)
    .where(inArray(householdSetting.householdId, householdIds));
  for (const r of rows) result.set(r.householdId, r.aiRecipes);
  return result;
}

/** The language each household's AI imports recipes into. Null, the default, keeps each recipe's own language. */
export async function recipeLanguagesFor(db: Db, householdIds: string[]): Promise<Map<string, string | null>> {
  const result = new Map<string, string | null>(householdIds.map((id) => [id, null]));
  if (householdIds.length === 0) return result;
  const rows = await db
    .select({ householdId: householdSetting.householdId, recipeLanguage: householdSetting.recipeLanguage })
    .from(householdSetting)
    .where(inArray(householdSetting.householdId, householdIds));
  for (const r of rows) result.set(r.householdId, r.recipeLanguage);
  return result;
}

/** The language this person's imports go into: their household's choice, or the recipe's own without one. */
export async function recipeLanguageForViewer(db: Db, viewer: Viewer): Promise<string | null> {
  const householdId = [...viewer.memberships.keys()][0];
  if (!householdId) return null;
  return (await recipeLanguagesFor(db, [householdId])).get(householdId) ?? null;
}

/** Which meals each household plans. Everything unless the owner chose fewer. */
export async function mealTimesFor(db: Db, householdIds: string[]): Promise<Map<string, MealTimes>> {
  const result = new Map(householdIds.map((id) => [id, ALL_MEAL_TIMES]));
  if (householdIds.length === 0) return result;
  const rows = await db
    .select({ householdId: householdSetting.householdId, mealTimes: householdSetting.mealTimes })
    .from(householdSetting)
    .where(inArray(householdSetting.householdId, householdIds));
  for (const r of rows) if (r.mealTimes) result.set(r.householdId, r.mealTimes);
  return result;
}

/** Each household's planning cycle. Every Monday, one list, unless the owner changed it. */
export async function planCyclesFor(db: Db, householdIds: string[]): Promise<Map<string, PlanCycle>> {
  const result = new Map(householdIds.map((id) => [id, DEFAULT_PLAN_CYCLE]));
  if (householdIds.length === 0) return result;
  const rows = await db
    .select({ householdId: householdSetting.householdId, planCycle: householdSetting.planCycle })
    .from(householdSetting)
    .where(inArray(householdSetting.householdId, householdIds));
  for (const r of rows) if (r.planCycle) result.set(r.householdId, r.planCycle);
  return result;
}

export async function planCycleFor(db: Db, householdId: string): Promise<PlanCycle> {
  return (await planCyclesFor(db, [householdId])).get(householdId)!;
}

/** Which meals this person plans: their household's choice, or everything without one. */
export async function mealTimesForViewer(db: Db, viewer: Viewer): Promise<MealTimes> {
  const householdId = [...viewer.memberships.keys()][0];
  if (!householdId) return ALL_MEAL_TIMES;
  return (await mealTimesFor(db, [householdId])).get(householdId)!;
}

/**
 * The AI to use for something in this household, or null when there's none
 * or the household turned it off. That's Homefarer's AI with the household's
 * pick of model, or the household's own (ai/sources.ts). With `userId`, each
 * call counts against that person's hourly cap (ai/limit.ts); leave it out
 * only to ask whether AI is on.
 */
export async function aiForHousehold(db: Db, householdId: string | null | undefined, userId?: string): Promise<Ai | null> {
  let ai: Ai | null;
  if (!householdId) {
    ai = managedAi(null);
  } else {
    const [[setting], row] = await Promise.all([
      db.select({ aiEnabled: householdSetting.aiEnabled }).from(householdSetting).where(eq(householdSetting.householdId, householdId)),
      householdAiRow(db, householdId),
    ]);
    if (setting?.aiEnabled === false) return null;
    ai = aiFromRow(row);
  }
  if (!ai) return null;
  return userId ? limitedFor(ai, userId) : ai;
}

/**
 * The AI to use for something the person does on their own (importing a
 * recipe, a private list): their household's choice applies to them too.
 */
export function aiForViewer(db: Db, viewer: Viewer): Promise<Ai | null> {
  return aiForHousehold(db, [...viewer.memberships.keys()][0], viewer.userId);
}
