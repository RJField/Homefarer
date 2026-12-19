import { baseStaples, categoryKey } from "@homefarer/shared";

import type { Db } from "./db";
import { householdIngredient } from "./db/schema";

/**
 * Gives a new household the base staples in its recipe language (English
 * when it keeps recipes as they came). Names it already has are left alone.
 */
export async function seedBaseStaples(db: Db, householdId: string, userId: string, language: string | null) {
  const names = baseStaples(language);
  await db
    .insert(householdIngredient)
    .values(names.map((name) => ({ householdId, key: categoryKey(name), name, category: "staple" as const, addedBy: userId })))
    .onConflictDoNothing();
}
