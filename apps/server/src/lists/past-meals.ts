import type { ClearedPastMeals, PastMeal } from "@homefarer/shared";
import { and, asc, eq, inArray, lt } from "drizzle-orm";

import { loadAccess, viewersOf, visibleTo } from "../access";
import type { AppEnv } from "../app";
import type { Db } from "../db";
import { listItem, listItemContribution, mealPlanEntry, shoppingList } from "../db/schema";
import { notify } from "../live";
import { recomputeItems } from "./add-ingredients";
import { itemOrder } from "./order";

type Viewer = AppEnv["Variables"]["viewer"];


/**
 * Groceries still to buy for meals planned before `today`: the parts of each
 * line those meals put there. Only lists the viewer can change, and only
 * meals they can see, so a private meal on a shared list stays private.
 * Lines already ticked off are bought, so they're left out. With `listId`,
 * only that list.
 */
async function pastParts(db: Db, viewer: Viewer, today: string, listId?: string) {
  const visible = await db
    .select()
    .from(shoppingList)
    .where(and(visibleTo(db, viewer, "shopping_list", shoppingList), listId ? eq(shoppingList.id, listId) : undefined));
  const lists = [];
  for (const l of visible) if ((await loadAccess(db, viewer, "shopping_list", l)).edit) lists.push(l);
  if (lists.length === 0) return { lists, parts: [] };
  const parts = await db
    .select({
      id: listItemContribution.id,
      itemId: listItem.id,
      listId: listItem.listId,
      text: listItem.text,
      quantity: listItemContribution.quantity,
      unit: listItemContribution.unit,
      mealId: mealPlanEntry.id,
      title: mealPlanEntry.title,
      day: mealPlanEntry.day,
      slot: mealPlanEntry.slot,
      recipeId: mealPlanEntry.recipeId,
    })
    .from(listItemContribution)
    .innerJoin(listItem, eq(listItem.id, listItemContribution.listItemId))
    .innerJoin(
      mealPlanEntry,
      and(eq(mealPlanEntry.id, listItemContribution.mealPlanEntryId), visibleTo(db, viewer, "meal_plan", mealPlanEntry)),
    )
    .where(and(inArray(listItem.listId, lists.map((l) => l.id)), eq(listItem.checked, false), lt(mealPlanEntry.day, today)))
    .orderBy(asc(mealPlanEntry.day), asc(mealPlanEntry.slot), ...itemOrder);
  return { lists, parts };
}

/** What clearing past meals would take off, grouped by meal, oldest first. */
export async function pastMeals(db: Db, viewer: Viewer, today: string, listId?: string): Promise<PastMeal[]> {
  const { lists, parts } = await pastParts(db, viewer, today, listId);
  if (parts.length === 0) return [];
  // A line goes only if every part of it is from a past meal.
  const going = new Set(parts.map((p) => p.id));
  const all = await db
    .select({ id: listItemContribution.id, itemId: listItemContribution.listItemId })
    .from(listItemContribution)
    .where(inArray(listItemContribution.listItemId, [...new Set(parts.map((p) => p.itemId))]));
  const stays = new Set(all.filter((p) => !going.has(p.id)).map((p) => p.itemId));

  const meals = new Map<string, PastMeal>();
  for (const p of parts) {
    const key = `${p.mealId}:${p.listId}`;
    let meal = meals.get(key);
    if (!meal) {
      meal = {
        mealId: p.mealId, title: p.title, day: p.day, slot: p.slot, recipeId: p.recipeId,
        listId: p.listId, listName: lists.find((l) => l.id === p.listId)!.name, items: [],
      };
      meals.set(key, meal);
    }
    meal.items.push({ itemId: p.itemId, text: p.text, quantity: p.quantity, unit: p.unit, goes: !stays.has(p.itemId) });
  }
  return [...meals.values()];
}

/**
 * Takes the groceries for meals planned before `today` back off the lists:
 * each line goes down by what those meals added, and a line only they needed
 * is removed. Ticked lines and anything typed in by hand stay.
 */
export async function clearPastMeals(
  db: Db,
  viewer: Viewer,
  today: string,
  listId?: string,
): Promise<ClearedPastMeals> {
  const { lists, parts } = await pastParts(db, viewer, today, listId);
  if (parts.length === 0) return { meals: 0, removed: 0, reduced: 0 };
  const itemIds = [...new Set(parts.map((p) => p.itemId))];
  await db.transaction(async (tx) => {
    await tx.delete(listItemContribution).where(inArray(listItemContribution.id, parts.map((p) => p.id)));
    await recomputeItems(tx, itemIds);
  });
  const left = await db.select({ id: listItem.id }).from(listItem).where(inArray(listItem.id, itemIds));
  const touched = new Set(parts.map((p) => p.listId));
  for (const l of lists) {
    if (!touched.has(l.id)) continue;
    await db.update(shoppingList).set({ updatedAt: new Date() }).where(eq(shoppingList.id, l.id));
    notify(await viewersOf(db, "shopping_list", l), { type: "list", id: l.id });
  }
  return {
    meals: new Set(parts.map((p) => p.mealId)).size,
    removed: itemIds.length - left.length,
    reduced: left.length,
  };
}
