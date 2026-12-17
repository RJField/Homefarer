import { addAmounts, ingredientKey, scaleAmount, UNITS, type Amount, type Unit } from "@homefarer/shared";
import { and, eq, inArray } from "drizzle-orm";

import type { Db } from "../db";
import { listItem, listItemContribution, shoppingList } from "../db/schema";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export interface IngredientToAdd {
  name: string;
  quantity: number | null;
  unit: string | null;
}

/** Where a batch came from, kept on each grocery line it adds to. */
export interface BatchOrigin {
  recipeId?: string | null;
  mealPlanEntryId?: string | null;
  /** Recipe or meal title. */
  label?: string | null;
  /** Who asked: who planned the meal, added the recipe or said it in the check-in. */
  addedBy: string;
}

/** One recipe's ingredients, to be scaled from `fromServings` to `toServings`. */
export interface IngredientBatch {
  ingredients: IngredientToAdd[];
  fromServings: number;
  toServings: number;
  origin: BatchOrigin;
}

interface Part {
  origin: BatchOrigin;
  amount: Amount | null;
}

interface Line {
  key: string;
  name: string;
  amount: Amount | null;
  parts: Part[];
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
      const part: Part = { origin: b.origin, amount };
      const same = lines.filter((l) => l.key === key);
      if (amount === null) {
        if (same.length === 0) lines.push({ key, name: ing.name, amount: null, parts: [part] });
        else same[0]!.parts.push(part);
        continue;
      }
      const unsized = same.find((l) => l.amount === null);
      const match = same.find((l) => l.amount !== null && sameDimension(l.amount, amount));
      if (match) match.amount = addAmounts(match.amount!, amount);
      else if (unsized) unsized.amount = amount;
      else lines.push({ key, name: ing.name, amount, parts: [] });
      (match ?? unsized ?? lines.at(-1)!).parts.push(part);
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

  // Lines typed in by hand have no record of where they came from yet; once a
  // recipe tops one up, the hand-typed amount is kept as the first part.
  const tracked = new Set(
    existing.length === 0
      ? []
      : (
          await tx
            .selectDistinct({ id: listItemContribution.listItemId })
            .from(listItemContribution)
            .where(inArray(listItemContribution.listItemId, existing.map((e) => e.id)))
        ).map((r) => r.id),
  );
  const contributions: (typeof listItemContribution.$inferInsert)[] = [];
  const record = (itemId: string, parts: Part[]) => {
    for (const p of parts) {
      contributions.push({
        listItemId: itemId, source: opts.source, recipeId: p.origin.recipeId ?? null,
        mealPlanEntryId: p.origin.mealPlanEntryId ?? null, label: p.origin.label ?? null,
        quantity: p.amount?.quantity ?? null, unit: p.amount?.unit ?? null, addedBy: p.origin.addedBy,
      });
    }
  };
  const keepTyped = (row: (typeof existing)[number]) => {
    if (tracked.has(row.id)) return;
    tracked.add(row.id);
    contributions.push({
      listItemId: row.id, source: row.source, quantity: row.quantity, unit: row.unit, addedBy: row.addedBy,
      createdAt: row.createdAt,
    });
  };

  let added = 0;
  let merged = 0;
  for (const line of combine(opts.batches)) {
    const same = onList.filter((e) => e.key === line.key);
    const amount = line.amount;
    if (amount === null) {
      if (same.length > 0) {
        merged++; // Already on the list, and there's no amount to add.
        keepTyped(same[0]!.row);
        record(same[0]!.row.id, line.parts);
      } else {
        const [row] = await tx
          .insert(listItem)
          .values({ listId: opts.listId, text: line.name, addedBy: opts.userId, source: opts.source })
          .returning({ id: listItem.id });
        record(row!.id, line.parts);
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
      keepTyped(target.row);
      record(target.row.id, line.parts);
      merged++;
    } else {
      const [row] = await tx
        .insert(listItem)
        .values({
          listId: opts.listId, text: line.name, quantity: amount.quantity, unit: amount.unit,
          addedBy: opts.userId, source: opts.source,
        })
        .returning({ id: listItem.id });
      record(row!.id, line.parts);
      added++;
    }
  }
  if (contributions.length > 0) await tx.insert(listItemContribution).values(contributions);
  await tx.update(shoppingList).set({ updatedAt: new Date() }).where(eq(shoppingList.id, opts.listId));
  return { added, merged };
}
