import { and, asc, eq, inArray, isNull } from "drizzle-orm";

import { loadAccess, viewersOf, visibleTo } from "../access";
import type { AppEnv } from "../app";
import type { Db } from "../db";
import { listItem, listItemContribution, mealPlanEntry, recipe, shoppingList } from "../db/schema";
import { notify } from "../live";
import { addIngredientsToList, recomputeItems } from "./add-ingredients";
import { boughtFor, ingredientsOf, stillNeeded } from "./meal-needs";
import { currentCycleList, weeklyListName } from "./plan-cycle";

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
