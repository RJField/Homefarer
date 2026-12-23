import { ingredientKey, type stapleIndexes } from "@homefarer/shared";
import { and, asc, eq, gte, inArray, isNotNull, isNull } from "drizzle-orm";

import { loadAccess, viewersOf, visibleTo } from "../access";
import type { AppEnv } from "../app";
import type { Db } from "../db";
import { listItem, listItemContribution, mealPlanEntry, recipe, shoppingList } from "../db/schema";
import { notify } from "../live";
import { addIngredientsToList, recomputeItems, type IngredientToAdd } from "./add-ingredients";
import { boughtFor, ingredientsOf, skipKeysAfterSwap, stillNeeded } from "./meal-needs";
import { currentCycleList, keepBought, weeklyListName } from "./plan-cycle";

type Viewer = AppEnv["Variables"]["viewer"];
type Entry = typeof mealPlanEntry.$inferSelect;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/**
 * The grocery list a planned meal's ingredients go on. A meal shared with the
 * household goes on the household's grocery list (this planning cycle's when
 * the household starts a new one each cycle, else the oldest one, so it's the
 * same list every time); a meal someone keeps to themselves goes on their own
 * list, so its ingredients don't show to the rest of the family. If there's no
 * such list yet, there's no `best`; `locked` says there is one the viewer
 * can't change.
 */
export async function findGroceryList(db: Db, viewer: Viewer, entry: Entry) {
  const shared = entry.householdId !== null && entry.visibility !== "private";
  const lists = await db
    .select()
    .from(shoppingList)
    .where(and(visibleTo(db, viewer, "shopping_list", shoppingList), isNull(shoppingList.archivedAt)))
    .orderBy(asc(shoppingList.createdAt));
  const fits = shared
    ? lists.filter((l) => l.householdId === entry.householdId && l.visibility === "household" && l.kind !== "store")
    : lists.filter((l) => l.ownerId === viewer.userId && l.visibility === "private" && l.kind !== "store");
  // A household that starts a new list each planning cycle uses this cycle's.
  const current = shared ? await currentCycleList(db, entry.householdId!) : null;
  const best = fits.find((l) => l.id === current) ?? fits.find((l) => l.kind === (shared ? "household" : "personal")) ?? fits[0];
  const locked = best !== undefined && !(await loadAccess(db, viewer, "shopping_list", best)).edit;
  return { best: locked ? undefined : best, locked, shared };
}

/** The meal's grocery list, made if there isn't one yet. Null when the viewer can't change it. */
async function groceryListFor(db: Db, viewer: Viewer, entry: Entry) {
  const { best, locked, shared } = await findGroceryList(db, viewer, entry);
  if (best) return best;
  if (locked) return null;
  const [made] = await db
    .insert(shoppingList)
    .values(
      shared
        ? { name: await weeklyListName(db, entry.householdId!, entry.day), kind: "household", householdId: entry.householdId, visibility: "household", ownerId: viewer.userId }
        : { name: "My groceries", kind: "personal", householdId: null, visibility: "private", ownerId: viewer.userId },
    )
    .returning();
  return made!;
}

/** Tells everyone who sees the list that it changed. */
async function announceList(db: Db, listId: string) {
  const list = await db.query.shoppingList.findFirst({ where: eq(shoppingList.id, listId) });
  if (list) notify(await viewersOf(db, "shopping_list", list), { type: "list", id: list.id });
}

/**
 * Puts a planned meal's ingredients on its grocery list, scaled to the meal's
 * servings and minus what's already at home or bought for it. Whoever planned the meal is
 * named as having asked for them. Returns the meal as saved.
 */
export async function addMealToList(db: Db, viewer: Viewer, entry: Entry): Promise<Entry> {
  if (!entry.recipeId || entry.listedAt) return entry;
  const r = await db.query.recipe.findFirst({ where: eq(recipe.id, entry.recipeId) });
  // Someone else's private recipe stays private, ingredients included.
  if (!r || !(await loadAccess(db, viewer, "recipe", r)).view) return entry;
  const list = await groceryListFor(db, viewer, entry);
  if (!list) return entry;
  const ings = await ingredientsOf(db, r.id);
  const bought = (await boughtFor(db, [entry])).get(entry.id)!;
  const saved = await db.transaction(async (tx) => {
    await addIngredientsToList(tx, {
      listId: list.id, userId: viewer.userId, source: "meal_plan",
      batches: [{
        ingredients: stillNeeded(ings, { fromServings: r.servings, toServings: entry.servings, skipKeys: entry.skipKeys, bought }),
        // Already scaled to the meal's servings.
        fromServings: 1, toServings: 1,
        origin: { recipeId: r.id, mealPlanEntryId: entry.id, label: entry.title, addedBy: entry.ownerId },
      }],
    });
    const [row] = await tx
      .update(mealPlanEntry)
      .set({ listedAt: new Date(), listId: list.id })
      .where(eq(mealPlanEntry.id, entry.id))
      .returning();
    return row!;
  });
  await announceList(db, list.id);
  return saved;
}

/**
 * Takes a meal's amounts back off the grocery list: each line goes down by
 * what the meal added, and a line only this meal needed is removed. Lines
 * already ticked off stay, since they're bought.
 */
export async function removeMealFromList(db: Db, entry: Entry): Promise<Entry> {
  if (!entry.listedAt) return entry;
  const saved = await db.transaction(async (tx: Tx) => {
    const parts = await tx
      .select({ id: listItemContribution.id, itemId: listItemContribution.listItemId })
      .from(listItemContribution)
      .innerJoin(listItem, eq(listItem.id, listItemContribution.listItemId))
      .where(and(eq(listItemContribution.mealPlanEntryId, entry.id), eq(listItem.checked, false)));
    if (parts.length > 0) {
      await tx.delete(listItemContribution).where(inArray(listItemContribution.id, parts.map((p) => p.id)));
      await recomputeItems(tx, [...new Set(parts.map((p) => p.itemId))]);
    }
    const [row] = await tx
      .update(mealPlanEntry)
      .set({ listedAt: null, listId: null })
      .where(eq(mealPlanEntry.id, entry.id))
      .returning();
    return row ?? { ...entry, listedAt: null, listId: null };
  });
  if (entry.listId) await announceList(db, entry.listId);
  return saved;
}

/**
 * Someone is taking a line off a list by hand. The planned meals that put it
 * there remember that, so changing a meal later doesn't bring it back: a line
 * still to buy counts as not needed for them, and a ticked one as bought.
 * Call it before the line is deleted.
 */
export async function leaveOffMeals(db: Db, item: typeof listItem.$inferSelect): Promise<void> {
  if (item.checked) return keepBought(db, eq(listItem.id, item.id));
  const meals = await db
    .selectDistinct({ id: mealPlanEntry.id, skipKeys: mealPlanEntry.skipKeys })
    .from(listItemContribution)
    .innerJoin(mealPlanEntry, eq(mealPlanEntry.id, listItemContribution.mealPlanEntryId))
    .where(eq(listItemContribution.listItemId, item.id));
  const key = ingredientKey(item.text);
  for (const m of meals) {
    if (m.skipKeys.includes(key)) continue;
    await db.update(mealPlanEntry).set({ skipKeys: [...m.skipKeys, key] }).where(eq(mealPlanEntry.id, m.id));
  }
}

/**
 * After a recipe is corrected, brings the grocery list in line for the meals
 * still to come that use it. What's bought stays and counts towards the new
 * amounts, and what was at home or taken off by hand stays off. Lines that
 * are still needed are changed in place, so a shopper's list doesn't jump.
 * Only meals the viewer can see are touched.
 */
export async function recipeChanged(
  db: Db,
  viewer: Viewer,
  recipeId: string,
  before: { ingredients: IngredientToAdd[]; servings: number },
  categories: Parameters<typeof stapleIndexes>[0],
): Promise<void> {
  const r = await db.query.recipe.findFirst({ where: eq(recipe.id, recipeId) });
  if (!r) return;
  const ings = await ingredientsOf(db, r.id);
  if (r.servings === before.servings && JSON.stringify(ings) === JSON.stringify(before.ingredients)) return;
  // Yesterday in UTC, so nobody's today is counted as past whatever their time zone.
  const since = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  const entries = await db
    .select()
    .from(mealPlanEntry)
    .where(
      and(
        eq(mealPlanEntry.recipeId, r.id), gte(mealPlanEntry.day, since), isNotNull(mealPlanEntry.listedAt),
        // A list someone deleted stays deleted.
        isNotNull(mealPlanEntry.listId), visibleTo(db, viewer, "meal_plan", mealPlanEntry),
      ),
    )
    .orderBy(asc(mealPlanEntry.day));
  const bought = await boughtFor(db, entries);
  const changed = new Set<string>();
  for (const entry of entries) {
    const own = await db.query.shoppingList.findFirst({ where: and(eq(shoppingList.id, entry.listId!), isNull(shoppingList.archivedAt)) });
    const list = own && (await loadAccess(db, viewer, "shopping_list", own)).edit ? own : (await findGroceryList(db, viewer, entry)).best;
    if (!list) continue;
    const skipKeys = skipKeysAfterSwap(categories, { ingredients: before.ingredients, skipKeys: entry.skipKeys }, ings);
    await db.transaction(async (tx) => {
      const old = await tx
        .select({ id: listItemContribution.id, itemId: listItemContribution.listItemId, listId: listItem.listId })
        .from(listItemContribution)
        .innerJoin(listItem, eq(listItem.id, listItemContribution.listItemId))
        .where(and(eq(listItemContribution.mealPlanEntryId, entry.id), eq(listItem.checked, false)));
      // The new amounts go on before the old ones come off, so a line both need is kept.
      await addIngredientsToList(tx, {
        listId: list.id, userId: viewer.userId, source: "meal_plan",
        batches: [{
          ingredients: stillNeeded(ings, { fromServings: r.servings, toServings: entry.servings, skipKeys, bought: bought.get(entry.id)! }),
          // Already scaled to the meal's servings.
          fromServings: 1, toServings: 1,
          origin: { recipeId: r.id, mealPlanEntryId: entry.id, label: entry.title, addedBy: entry.ownerId },
        }],
      });
      if (old.length > 0) {
        await tx.delete(listItemContribution).where(inArray(listItemContribution.id, old.map((p) => p.id)));
        await recomputeItems(tx, [...new Set(old.map((p) => p.itemId))]);
      }
      await tx.update(mealPlanEntry).set({ skipKeys, listId: list.id }).where(eq(mealPlanEntry.id, entry.id));
      for (const p of old) changed.add(p.listId);
    });
    changed.add(list.id);
  }
  for (const id of changed) await announceList(db, id);
}
