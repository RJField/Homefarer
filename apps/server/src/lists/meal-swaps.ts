import { amountIn, addAmounts, ingredientKey, UNITS, type Amount, type Grocery, type MealSwaps, type SwapEffect } from "@homefarer/shared";
import { and, asc, eq, gte, inArray, lte, ne } from "drizzle-orm";

import { visibleTo } from "../access";
import type { AppEnv } from "../app";
import type { Db } from "../db";
import { listItem, listItemContribution, mealPlanEntry, recipe, recipeIngredient } from "../db/schema";
import { conflictsAmong, eatersOf, loadNeeds } from "../dietary";
import { householdCategories } from "../routes/ingredients";
import type { IngredientToAdd } from "./add-ingredients";
import { findGroceryList } from "./meal-groceries";
import { addUp, boughtFor, skipKeysAfterSwap, stillNeeded } from "./meal-needs";

type Viewer = AppEnv["Variables"]["viewer"];
type Entry = typeof mealPlanEntry.$inferSelect;

/** How far back "last had it" looks. */
const HISTORY_DAYS = 180;
/** Planned this close to the meal, on either side, is too soon to suggest again without a reason. */
const SOON_DAYS = 7;
/** How many options are marked as worth suggesting. */
const SUGGESTED = 5;

function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const daysBetween = (a: string, b: string) => Math.abs(Date.parse(b) - Date.parse(a)) / 86_400_000;

/** What one meal needs of each thing, by key, with one total per kind of unit. */
function totals(groceries: Grocery[]): Map<string, { text: string; amounts: Amount[] }> {
  const out = new Map<string, { text: string; amounts: Amount[] }>();
  for (const g of groceries) {
    const key = ingredientKey(g.text);
    const line = out.get(key) ?? { text: g.text, amounts: [] };
    out.set(key, line);
    const amount = amountIn(g.quantity, g.unit);
    if (!amount) continue;
    const at = line.amounts.findIndex((a) => UNITS[a.unit].dimension === UNITS[amount.unit].dimension);
    if (at < 0) line.amounts.push(amount);
    else line.amounts[at] = addAmounts(line.amounts[at]!, amount)!;
  }
  return out;
}

function sameAmounts(a: Amount[], b: Amount[]): boolean {
  return (
    a.length === b.length &&
    a.every((x) =>
      b.some((y) => {
        const [ux, uy] = [UNITS[x.unit], UNITS[y.unit]];
        // Within one percent: 1 cup and 237 ml are the same shopping.
        return ux.dimension === uy.dimension && Math.abs(x.quantity * ux.toBase - y.quantity * uy.toBase) <= 0.01 * x.quantity * ux.toBase;
      }),
    )
  );
}

/** The grocery list as it stands: what's still to buy, and this meal's part in it. */
interface ListNow {
  /** Keys of everything still to buy on the list. */
  open: Set<string>;
  /** What the meal has on lists, not yet bought. */
  mine: Grocery[];
  /** Keys still on the list once the meal's part is gone. */
  staying: Set<string>;
}

async function listNow(db: Db, viewer: Viewer, entry: Entry): Promise<ListNow> {
  const listId = (await findGroceryList(db, viewer, entry)).best?.id;
  const openItems = listId
    ? await db.select({ id: listItem.id, text: listItem.text }).from(listItem).where(and(eq(listItem.listId, listId), eq(listItem.checked, false)))
    : [];
  const mine = await db
    .select({ itemId: listItem.id, text: listItem.text, quantity: listItemContribution.quantity, unit: listItemContribution.unit })
    .from(listItemContribution)
    .innerJoin(listItem, eq(listItem.id, listItemContribution.listItemId))
    .where(and(eq(listItemContribution.mealPlanEntryId, entry.id), eq(listItem.checked, false)))
    .orderBy(asc(listItem.text));
  const lines = new Map([...openItems, ...mine.map((m) => ({ id: m.itemId, text: m.text }))].map((i) => [i.id, ingredientKey(i.text)]));
  // A line stays when something besides this meal put an amount on it, or it was typed in.
  const parts = mine.length
    ? await db
        .select({ itemId: listItemContribution.listItemId, mealId: listItemContribution.mealPlanEntryId })
        .from(listItemContribution)
        .where(inArray(listItemContribution.listItemId, mine.map((m) => m.itemId)))
    : [];
  const going = new Set(mine.map((m) => m.itemId).filter((id) => !parts.some((p) => p.itemId === id && p.mealId !== entry.id)));
  return {
    open: new Set(lines.values()),
    mine: mine.map(({ itemId: _, ...g }) => g),
    staying: new Set([...lines].filter(([id]) => !going.has(id)).map(([, key]) => key)),
  };
}

/** What replacing the meal's part of the list with `needs` does to it. */
export function swapEffect(list: ListNow, needs: Grocery[]): Omit<SwapEffect, "usesBought"> {
  const before = totals(list.mine);
  const after = totals(needs);
  const line = (t: { text: string; amounts: Amount[] }): Grocery => ({
    text: t.text, quantity: t.amounts[0]?.quantity ?? null, unit: t.amounts[0]?.unit ?? null,
  });
  const adds: Grocery[] = [], drops: Grocery[] = [], changes: string[] = [];
  for (const [key, t] of after) {
    if (!list.open.has(key)) adds.push(line(t));
    else if (!sameAmounts(before.get(key)?.amounts ?? [], t.amounts)) changes.push(t.text);
  }
  for (const [key, t] of before) {
    if (after.has(key)) continue;
    if (!list.staying.has(key)) drops.push(line(t));
    else if (t.amounts.length > 0) changes.push(t.text);
  }
  return { adds, drops, changes };
}

/**
 * Everything a planned meal could be swapped for, best first, and what each
 * would do to the grocery list. No AI: a recipe ranks higher the less it adds
 * to the shop, the more it uses of what was already bought for the meal, the
 * longer since the household last had it, and the quicker it is. Recipes that
 * clash with someone's diet, are for another meal of the day, or that the
 * rest of the household can't open are left out of the suggestions, but can
 * still be picked.
 */
export async function mealSwaps(db: Db, viewer: Viewer, entry: Entry): Promise<MealSwaps> {
  const recipes = await db
    .select({
      id: recipe.id, title: recipe.title, servings: recipe.servings, prepMinutes: recipe.prepMinutes,
      cookMinutes: recipe.cookMinutes, tags: recipe.tags, visibility: recipe.visibility,
    })
    .from(recipe)
    .where(visibleTo(db, viewer, "recipe", recipe))
    .orderBy(asc(recipe.title));
  const ingredients = new Map<string, IngredientToAdd[]>(recipes.map((r) => [r.id, []]));
  if (recipes.length > 0) {
    const rows = await db
      .select({ recipeId: recipeIngredient.recipeId, name: recipeIngredient.name, quantity: recipeIngredient.quantity, unit: recipeIngredient.unit })
      .from(recipeIngredient)
      .where(inArray(recipeIngredient.recipeId, recipes.map((r) => r.id)))
      .orderBy(asc(recipeIngredient.position));
    for (const { recipeId, ...ing } of rows) ingredients.get(recipeId)!.push(ing);
  }

  const planned = await db
    .select({ recipeId: mealPlanEntry.recipeId, day: mealPlanEntry.day })
    .from(mealPlanEntry)
    .where(
      and(
        visibleTo(db, viewer, "meal_plan", mealPlanEntry),
        ne(mealPlanEntry.id, entry.id),
        gte(mealPlanEntry.day, addDays(entry.day, -HISTORY_DAYS)),
        lte(mealPlanEntry.day, addDays(entry.day, SOON_DAYS)),
      ),
    )
    .orderBy(asc(mealPlanEntry.day));
  const when = (recipeId: string | null) => {
    const days = recipeId ? planned.filter((p) => p.recipeId === recipeId).map((p) => p.day) : [];
    return { lastDay: days.findLast((d) => d <= entry.day) ?? null, nextDay: days.find((d) => d > entry.day) ?? null };
  };
  const minutesOf = (r: (typeof recipes)[number]) => (r.prepMinutes ?? 0) + (r.cookMinutes ?? 0) || null;

  const list = await listNow(db, viewer, entry);
  const bought = addUp((await boughtFor(db, [entry])).get(entry.id)!);
  const boughtKeys = new Map(bought.map((g) => [ingredientKey(g.text), g.text]));
  const home = [...viewer.memberships.keys()][0];
  const categories = home ? await householdCategories(db, home) : [];
  const eaters = await eatersOf(db, entry);
  const needs = await loadNeeds(db, eaters);
  const before = { ingredients: (entry.recipeId && ingredients.get(entry.recipeId)) || [], skipKeys: entry.skipKeys };
  const shared = entry.visibility !== "private";

  const ranked = recipes
    .filter((r) => r.id !== entry.recipeId)
    .map((r) => {
      const ings = ingredients.get(r.id)!;
      const still = stillNeeded(ings, {
        fromServings: r.servings, toServings: entry.servings, skipKeys: skipKeysAfterSwap(categories, before, ings), bought,
      });
      const uses = new Set(ings.map((i) => ingredientKey(i.name)));
      const effect: SwapEffect = {
        ...swapEffect(list, still.map((i) => ({ text: i.name, quantity: i.quantity, unit: i.unit }))),
        usesBought: [...boughtKeys].filter(([key]) => uses.has(key)).map(([, text]) => text),
      };
      const conflicts = conflictsAmong(eaters, needs, ings.length > 0 ? ings.map((i) => i.name) : [r.title]);
      const days = when(r.id);
      const gap = Math.min(...[days.lastDay, days.nextDay].filter((d) => d !== null).map((d) => daysBetween(entry.day, d)), Infinity);
      const otherSlot = ["breakfast", "lunch", "dinner"].some((s) => s !== entry.slot && hasTag(r.tags, s)) && !hasTag(r.tags, entry.slot);
      const fits = conflicts.length === 0 && !otherSlot && ings.length > 0 && !(shared && r.visibility === "private");
      const score =
        effect.adds.length - 2 * effect.usesBought.length + (gap <= SOON_DAYS ? 8 : gap <= 2 * SOON_DAYS ? 3 : 0) + (minutesOf(r) ?? 45) / 30;
      return { fits, score, option: { recipeId: r.id, title: r.title, minutes: minutesOf(r), ...days, conflicts, effect } };
    })
    .sort((a, b) => Number(b.fits) - Number(a.fits) || a.score - b.score);

  const current = recipes.find((r) => r.id === entry.recipeId);
  return {
    current: { minutes: current ? minutesOf(current) : null, ...when(entry.recipeId) },
    bought,
    options: ranked.map(({ fits, option }, i) => ({ ...option, suggested: fits && i < SUGGESTED })),
    withoutRecipe: { ...swapEffect(list, []), usesBought: [] },
  };
}

const hasTag = (tags: string[], tag: string) => tags.some((t) => t.trim().toLowerCase() === tag);
