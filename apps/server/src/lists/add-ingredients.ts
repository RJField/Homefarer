import { ingredientKey, scaleAmount, sumAmounts, UNITS, type Amount, type Unit } from "@homefarer/shared";
import { and, eq } from "drizzle-orm";

import type { Db } from "../db";
import { listItem, shoppingList } from "../db/schema";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export interface IngredientToAdd {
  name: string;
  quantity: number | null;
  unit: string | null;
}

/**
 * Puts ingredients on a shopping list, scaled from `fromServings` to
 * `toServings`. Lines for the same thing are merged with what is already on
 * the list and still unticked: 200 g butter + 0.5 kg butter = 700 g butter.
 * Run it in a transaction; call it several times in the same one to add
 * several recipes, as the meal plan does.
 */
export async function addIngredientsToList(
  tx: Tx,
  opts: {
    listId: string;
    userId: string;
    source: "recipe" | "meal_plan" | "chat";
    ingredients: IngredientToAdd[];
    fromServings: number;
    toServings: number;
  },
): Promise<{ added: number; merged: number }> {
  const existing = await tx
    .select()
    .from(listItem)
    .where(and(eq(listItem.listId, opts.listId), eq(listItem.checked, false)));

  let added = 0;
  let merged = 0;
  for (const ing of opts.ingredients) {
    // "3 cloves garlic" has no unit but is still a count, so it is counted in pieces.
    const unit = ing.unit && ing.unit in UNITS ? (ing.unit as Unit) : ing.quantity !== null && !ing.unit ? "piece" : null;
    let amount: Amount | null =
      ing.quantity !== null && unit ? scaleAmount({ quantity: ing.quantity, unit }, opts.fromServings, opts.toServings) : null;
    // Nobody buys 1.5 onions: whole things are rounded up for the shop.
    if (amount?.unit === "piece") amount = { ...amount, quantity: Math.ceil(amount.quantity - 1e-9) };
    const match = existing.find(
      (e) =>
        ingredientKey(e.text) === ingredientKey(ing.name) &&
        ((amount === null && e.quantity === null) ||
          (amount !== null && e.quantity !== null && e.unit !== null && e.unit in UNITS &&
            UNITS[e.unit as Unit].dimension === UNITS[amount.unit].dimension)),
    );
    if (match && amount && match.quantity !== null) {
      const [sum] = sumAmounts([{ quantity: match.quantity, unit: match.unit as Unit }, amount]);
      await tx.update(listItem).set({ quantity: sum!.quantity, unit: sum!.unit }).where(eq(listItem.id, match.id));
      match.quantity = sum!.quantity;
      match.unit = sum!.unit;
      merged++;
    } else if (match && !amount) {
      merged++; // Already on the list, and there's no amount to add.
    } else {
      const [row] = await tx
        .insert(listItem)
        .values({
          listId: opts.listId, text: ing.name, quantity: amount?.quantity ?? null, unit: amount?.unit ?? null,
          addedBy: opts.userId, source: opts.source,
        })
        .returning();
      existing.push(row!);
      added++;
    }
  }
  await tx.update(shoppingList).set({ updatedAt: new Date() }).where(eq(shoppingList.id, opts.listId));
  return { added, merged };
}
