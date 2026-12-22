import { findDietaryConflicts, type DietaryConflict, type DietaryNeeds } from "@homefarer/shared";
import { asc, eq, inArray } from "drizzle-orm";
import { viewersOf } from "./access";
import type { Db } from "./db";
import { dietaryNeed, mealPlanEntry, member, recipeIngredient, user } from "./db/schema";

/** A clash between a meal and one person's dietary needs. */
export interface PersonConflict extends DietaryConflict {
  userId: string;
  name: string;
}

type Entry = typeof mealPlanEntry.$inferSelect;

/** Dietary needs of these people, by id, with their names. People with none are left out. */
export async function loadNeeds(db: Db, userIds: string[]): Promise<Map<string, { name: string; needs: DietaryNeeds }>> {
  if (userIds.length === 0) return new Map();
  // Row-level security only returns needs of people the viewer shares a household with.
  const rows = await db
    .select({ userId: dietaryNeed.userId, needs: dietaryNeed.needs, name: user.name })
    .from(dietaryNeed)
    .innerJoin(user, eq(user.id, dietaryNeed.userId))
    .where(inArray(dietaryNeed.userId, userIds));
  return new Map(rows.map((r) => [r.userId, { name: r.name, needs: r.needs }]));
}

/** Ingredient names of each recipe the viewer can read. A recipe they can't read is missing. */
async function ingredientNames(db: Db, recipeIds: string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  if (recipeIds.length === 0) return out;
  const rows = await db
    .select({ recipeId: recipeIngredient.recipeId, name: recipeIngredient.name })
    .from(recipeIngredient)
    .where(inArray(recipeIngredient.recipeId, recipeIds))
    .orderBy(asc(recipeIngredient.position));
  for (const r of rows) out.set(r.recipeId, [...(out.get(r.recipeId) ?? []), r.name]);
  return out;
}

/** Each person's clashes with these ingredients, in the order the people are given. */
export function conflictsAmong(
  people: string[],
  needs: Map<string, { name: string; needs: DietaryNeeds }>,
  ingredients: string[],
): PersonConflict[] {
  return people.flatMap((userId) => {
    const n = needs.get(userId);
    return n ? findDietaryConflicts(n.needs, ingredients).map((c) => ({ ...c, userId, name: n.name })) : [];
  });
}

/** Everyone a meal is planned for: the whole household for a shared meal, only its owner for a private one. */
export async function eatersOf(db: Db, entry: Entry): Promise<string[]> {
  if (!entry.householdId || entry.visibility !== "household") return viewersOf(db, "meal_plan", entry);
  const rows = await db.select({ userId: member.userId }).from(member).where(eq(member.organizationId, entry.householdId));
  return rows.map((r) => r.userId);
}

/**
 * Clashes for each planned meal, by meal id. A meal is checked against
 * everyone it's planned for: the whole household for a shared meal, only
 * its owner for a private one. Without a recipe the viewer can read, the
 * meal's title is checked instead ("Shrimp tacos").
 */
export async function mealConflicts(db: Db, entries: Entry[]): Promise<Map<string, PersonConflict[]>> {
  const out = new Map<string, PersonConflict[]>();
  if (entries.length === 0) return out;

  const households = [...new Set(entries.flatMap((e) => (e.householdId && e.visibility === "household" ? [e.householdId] : [])))];
  const members = households.length === 0
    ? []
    : await db
        .select({ householdId: member.organizationId, userId: member.userId })
        .from(member)
        .where(inArray(member.organizationId, households));

  const eaters = new Map<string, string[]>();
  for (const e of entries) {
    if (e.householdId && e.visibility === "household") {
      eaters.set(e.id, members.filter((m) => m.householdId === e.householdId).map((m) => m.userId));
    } else if (e.visibility === "members") {
      eaters.set(e.id, await viewersOf(db, "meal_plan", e));
    } else {
      eaters.set(e.id, [e.ownerId]);
    }
  }

  const needs = await loadNeeds(db, [...new Set([...eaters.values()].flat())]);
  if (needs.size === 0) return out;
  const ingredients = await ingredientNames(db, [...new Set(entries.flatMap((e) => (e.recipeId ? [e.recipeId] : [])))]);

  for (const e of entries) {
    const names = (e.recipeId && ingredients.get(e.recipeId)) || [e.title];
    const found = conflictsAmong(eaters.get(e.id)!, needs, names);
    if (found.length > 0) out.set(e.id, found);
  }
  return out;
}
