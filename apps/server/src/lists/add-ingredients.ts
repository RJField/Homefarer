import { addAmounts, ingredientKey, scaleAmount, UNITS, type Amount, type Unit } from "@homefarer/shared";
import { and, eq } from "drizzle-orm";

import type { Db } from "../db";
import { listItem, shoppingList } from "../db/schema";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export interface IngredientToAdd {
  name: string;
  quantity: number | null;
  unit: string | null;
}

/** One recipe's ingredients, to be scaled from `fromServings` to `toServings`. */
export interface IngredientBatch {
  ingredients: IngredientToAdd[];
  fromServings: number;
  toServings: number;
}

interface Line {
  key: string;
  name: string;
  amount: Amount | null;
}

function amountOf(ing: IngredientToAdd, fromServings: number, toServings: number): Amount | null {
  // "3 cloves garlic" has no unit but is still a count, so it is counted in pieces.
  const unit = ing.unit && ing.unit in UNITS ? (ing.unit as Unit) : ing.quantity !== null && !ing.unit ? "piece" : null;
  return ing.quantity !== null && unit ? scaleAmount({ quantity: ing.quantity, unit }, fromServings, toServings) : null;
}

const sameDimension = (a: Amount, b: Amount) => UNITS[a.unit].dimension === UNITS[b.unit].dimension;

/**
 * Adds up what several recipes need, before anything is rounded: half an onion
 * in two meals is one onion, not two. "Salt" with no amount is dropped when
 * another recipe says how much salt.
 */
function combine(batches: IngredientBatch[]): Line[] {
  const lines: Line[] = [];
  for (const b of batches) {
    for (const ing of b.ingredients) {
      const key = ingredientKey(ing.name);
      const amount = amountOf(ing, b.fromServings, b.toServings);
      const same = lines.filter((l) => l.key === key);
      if (amount === null) {
        if (same.length === 0) lines.push({ key, name: ing.name, amount: null });
        continue;
      }
      const unsized = same.find((l) => l.amount === null);
      const match = same.find((l) => l.amount !== null && sameDimension(l.amount, amount));
      if (match) match.amount = addAmounts(match.amount!, amount);
      else if (unsized) unsized.amount = amount;
      else lines.push({ key, name: ing.name, amount });
    }
  }
  // Nobody buys 1.5 onions: whole things are rounded up for the shop.
  for (const l of lines) {
    if (l.amount?.unit === "piece") l.amount = { ...l.amount, quantity: Math.ceil(l.amount.quantity - 1e-9) };
  }
  return lines;
}

/**
 * Puts the ingredients of one or more recipes on a shopping list, each scaled
 * to its servings. The same thing from several recipes becomes one line, and
 * lines are merged with what is already on the list and still unticked:
 * 200 g butter + 0.5 kg butter = 700 g butter, 2 tbsp + 1 tbsp = 3 tbsp.
 * Run it in a transaction.
 */
export async function addIngredientsToList(
  tx: Tx,
  opts: {
    listId: string;
    userId: string;
    source: "recipe" | "meal_plan" | "chat";
    batches: IngredientBatch[];
  },
): Promise<{ added: number; merged: number }> {
  const existing = await tx
    .select()
    .from(listItem)
    .where(and(eq(listItem.listId, opts.listId), eq(listItem.checked, false)));
  const onList = existing.map((e) => ({
    row: e,
    key: ingredientKey(e.text),
    amount: e.quantity !== null && e.unit !== null && e.unit in UNITS ? { quantity: e.quantity, unit: e.unit as Unit } : null,
  }));

  let added = 0;
  let merged = 0;
  for (const line of combine(opts.batches)) {
    const same = onList.filter((e) => e.key === line.key);
    const amount = line.amount;
    if (amount === null) {
      if (same.length > 0) merged++; // Already on the list, and there's no amount to add.
      else {
        await tx.insert(listItem).values({ listId: opts.listId, text: line.name, addedBy: opts.userId, source: opts.source });
        added++;
      }
      continue;
    }
    const match = same.find((e) => e.amount !== null && sameDimension(e.amount, amount));
    const unsized = same.find((e) => e.row.quantity === null);
    if (match || unsized) {
      const total = match ? addAmounts(match.amount!, amount)! : amount;
      const target = (match ?? unsized)!;
      await tx.update(listItem).set({ quantity: total.quantity, unit: total.unit }).where(eq(listItem.id, target.row.id));
      merged++;
    } else {
      await tx.insert(listItem).values({
        listId: opts.listId, text: line.name, quantity: amount.quantity, unit: amount.unit,
        addedBy: opts.userId, source: opts.source,
      });
      added++;
    }
  }
  await tx.update(shoppingList).set({ updatedAt: new Date() }).where(eq(shoppingList.id, opts.listId));
  return { added, merged };
}
