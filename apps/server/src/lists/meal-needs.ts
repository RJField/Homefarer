import { addAmounts, categoryKey, ingredientKey, scaleAmount, stapleIndexes, UNITS, type Amount, type Grocery, type Unit } from "@homefarer/shared";
import { and, asc, eq, inArray } from "drizzle-orm";

import type { Db } from "../db";
import { listItem, listItemContribution, mealPlanEntry, recipeIngredient } from "../db/schema";
import type { IngredientToAdd } from "./add-ingredients";

type Entry = typeof mealPlanEntry.$inferSelect;
type Tx = Pick<Db, "select">;

/** An amount in a unit that can be added up; a number without a unit counts things. Null for "some salt". */
export function amountIn(quantity: number | null, unit: string | null): Amount | null {
  if (quantity === null) return null;
  if (!unit) return { quantity, unit: "piece" };
  return unit in UNITS ? { quantity, unit: unit as Unit } : null;
}

/** A recipe's ingredients, in order. */
export async function ingredientsOf(db: Tx, recipeId: string): Promise<IngredientToAdd[]> {
  return db
    .select({ name: recipeIngredient.name, quantity: recipeIngredient.quantity, unit: recipeIngredient.unit })
    .from(recipeIngredient)
    .where(eq(recipeIngredient.recipeId, recipeId))
    .orderBy(asc(recipeIngredient.position));
}

/**
 * What has been bought for each of these meals: its share of the lines ticked
 * off, on lists the viewer can see, and what it had in the basket when that
 * was last emptied.
 */
export async function boughtFor(db: Tx, entries: Entry[]): Promise<Map<string, Grocery[]>> {
  const out = new Map(entries.map((e) => [e.id, [...e.bought]]));
  if (entries.length === 0) return out;
  const rows = await db
    .select({
      mealId: listItemContribution.mealPlanEntryId,
      text: listItem.text,
      quantity: listItemContribution.quantity,
      unit: listItemContribution.unit,
    })
    .from(listItemContribution)
    .innerJoin(listItem, eq(listItem.id, listItemContribution.listItemId))
    .where(and(inArray(listItemContribution.mealPlanEntryId, entries.map((e) => e.id)), eq(listItem.checked, true)))
    .orderBy(asc(listItem.text), asc(listItemContribution.createdAt));
  for (const { mealId, ...g } of rows) out.get(mealId!)!.push(g);
  return out;
}

/** The same thing bought twice (before and after a change) as one line. */
export function addUp(groceries: Grocery[]): Grocery[] {
  const out: Grocery[] = [];
  for (const g of groceries) {
    const amount = amountIn(g.quantity, g.unit);
    const at = out.findIndex((o) => {
      const other = amountIn(o.quantity, o.unit);
      return ingredientKey(o.text) === ingredientKey(g.text) && (!amount || !other || addAmounts(other, amount) !== null);
    });
    if (at < 0) {
      out.push(g);
      continue;
    }
    const other = amountIn(out[at]!.quantity, out[at]!.unit);
    const sum = amount && other ? addAmounts(other, amount) : (other ?? amount);
    if (sum) out[at] = { text: out[at]!.text, ...sum };
  }
  return out;
}

/**
 * What a meal still needs from the shop: the recipe for the meal's servings,
 * without what's at home and without what was already bought for this meal.
 * So changing a meal after shopping puts only the difference on the list.
 */
export function stillNeeded(
  ingredients: IngredientToAdd[],
  meal: { fromServings: number; toServings: number; skipKeys: string[]; bought: Grocery[] },
): IngredientToAdd[] {
  const skip = new Set(meal.skipKeys.map(ingredientKey));
  const left = meal.bought.map((g) => ({ key: ingredientKey(g.text), amount: amountIn(g.quantity, g.unit) }));
  return ingredients.flatMap((ing): IngredientToAdd[] => {
    const key = ingredientKey(ing.name);
    if (skip.has(key)) return [];
    const need = amountIn(ing.quantity, ing.unit);
    const have = left.filter((b) => b.key === key);
    if (!need) return have.length > 0 ? [] : [{ name: ing.name, quantity: null, unit: null }];
    let still = scaleAmount(need, meal.fromServings, meal.toServings);
    for (const b of have) {
      // Bought without an amount ("salt"): there's no telling how much, so it counts as enough.
      if (!b.amount) return [];
      // 2 onions bought don't say anything about 300 g of onion.
      if (UNITS[still.unit].dimension !== UNITS[b.amount.unit].dimension) continue;
      const used = Math.min(still.quantity * UNITS[still.unit].toBase, b.amount.quantity * UNITS[b.amount.unit].toBase);
      still = { ...still, quantity: still.quantity - used / UNITS[still.unit].toBase };
      b.amount = { ...b.amount, quantity: b.amount.quantity - used / UNITS[b.amount.unit].toBase };
    }
    // Less than a hundredth is rounding, not something to buy.
    return still.quantity < 0.01 ? [] : [{ name: ing.name, ...still }];
  });
}

/**
 * The ingredients to leave off the list when a planned meal becomes another
 * recipe, by key: the household's staples and whatever was at home for the
 * old meal. A staple someone chose to buy for the old meal is bought for the
 * new one too.
 */
export function skipKeysAfterSwap(
  categories: Parameters<typeof stapleIndexes>[0],
  before: { ingredients: { name: string }[]; skipKeys: string[] },
  after: { name: string }[],
): string[] {
  const skipped = new Set(before.skipKeys);
  const buying = new Set(before.ingredients.filter((i) => !skipped.has(ingredientKey(i.name))).map((i) => categoryKey(i.name)));
  const staples = new Set(stapleIndexes(categories, after));
  return [
    ...new Set(
      after.flatMap((ing, i) => {
        const key = ingredientKey(ing.name);
        return skipped.has(key) || (staples.has(i) && !buying.has(categoryKey(ing.name))) ? [key] : [];
      }),
    ),
  ];
}
