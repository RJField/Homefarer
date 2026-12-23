import { addAmounts, amountIn, ingredientKey, isWhole, lineToJoin, scaleAmount, UNITS, type Amount, type Unit } from "@homefarer/shared";
import { and, asc, eq, inArray } from "drizzle-orm";

import type { Db } from "../db";
import { listItem, listItemContribution, shoppingList } from "../db/schema";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Item = typeof listItem.$inferSelect;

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
  // Nobody buys 1.5 onions or half a can: whole things are rounded up for the shop.
  for (const l of lines) {
    if (l.amount && isWhole(l.amount.unit)) l.amount = { ...l.amount, quantity: Math.ceil(l.amount.quantity - 1e-9) };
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
  const topped = new Set<string>();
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
      topped.add(target.row.id);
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
  // Totals come from every part, so half an onion planned on two days is one onion.
  await recomputeItems(tx, [...topped]);
  await tx.update(shoppingList).set({ updatedAt: new Date() }).where(eq(shoppingList.id, opts.listId));
  return { added, merged };
}

/**
 * Sets each line's amount to the total of the parts that put it on the list,
 * rounding whole things up only once. A line with no parts left (its meals were
 * taken off the plan) is removed. Lines already ticked are left as they are.
 * What someone changed the amount by is kept on top, unless that leaves nothing
 * to buy for parts that are still there.
 */
export async function recomputeItems(tx: Tx, itemIds: string[]): Promise<void> {
  if (itemIds.length === 0) return;
  const items = await tx
    .select()
    .from(listItem)
    .where(and(inArray(listItem.id, itemIds), eq(listItem.checked, false)));
  const parts = await tx.select().from(listItemContribution).where(inArray(listItemContribution.listItemId, itemIds));
  for (const item of items) {
    const mine = parts.filter((p) => p.listItemId === item.id);
    if (mine.length === 0) {
      await tx.delete(listItem).where(eq(listItem.id, item.id));
      continue;
    }
    const amounts = mine.flatMap((p) =>
      p.quantity !== null && p.unit !== null && p.unit in UNITS ? [{ quantity: p.quantity, unit: p.unit as Unit }] : [],
    );
    const adjust = amountIn(item.adjustQuantity, item.adjustUnit);
    const lead = adjust ?? amounts.find((a) => item.unit !== null && item.unit in UNITS && sameDimension(a, { quantity: 0, unit: item.unit as Unit })) ?? amounts[0];
    let total: Amount | null = null;
    for (const a of amounts) {
      if (!lead || !sameDimension(a, lead)) continue;
      total = total ? addAmounts(total, a) : a;
    }
    const adjusted = adjust && (total ? addAmounts(total, adjust) : adjust);
    const keep = adjusted !== null && adjusted.quantity > 0;
    if (keep) total = adjusted;
    if (total && isWhole(total.unit)) total = { ...total, quantity: Math.ceil(total.quantity - 1e-9) };
    if (total?.quantity === item.quantity && total?.unit === item.unit && (keep || !adjust)) continue;
    await tx
      .update(listItem)
      .set({ quantity: total?.quantity ?? null, unit: total?.unit ?? null, ...(keep ? {} : { adjustQuantity: null, adjustUnit: null }) })
      .where(eq(listItem.id, item.id));
  }
}

/**
 * Someone set a line's amount by hand. Something one person typed or asked for
 * just gets the new amount. A line that recipes or several people add to keeps
 * their parts, and the difference beside them.
 */
export async function setAmount(tx: Tx, item: Item, amount: Amount): Promise<void> {
  const parts = await tx.select().from(listItemContribution).where(eq(listItemContribution.listItemId, item.id));
  let adjust: Amount | null = null;
  const [only] = parts;
  if (parts.length === 1 && (only!.source === "manual" || only!.source === "chat")) {
    await tx.update(listItemContribution).set(amount).where(eq(listItemContribution.id, only!.id));
  } else if (parts.length > 0) {
    const added = parts.reduce((sum, p) => {
      const a = amountIn(p.quantity, p.unit);
      return a && sameDimension(a, amount) ? sum + a.quantity * UNITS[a.unit].toBase : sum;
    }, 0);
    const quantity = amount.quantity - added / UNITS[amount.unit].toBase;
    // Less than a hundredth is rounding, not a change.
    if (Math.abs(quantity) >= 0.01) adjust = { quantity, unit: amount.unit };
  }
  await tx
    .update(listItem)
    .set({ ...amount, adjustQuantity: adjust?.quantity ?? null, adjustUnit: adjust?.unit ?? null })
    .where(eq(listItem.id, item.id));
}

/**
 * Puts one typed or asked-for thing on a list. It joins the line for the same
 * thing still to buy when the amounts add up, as a part with the id it was sent
 * with, so sending it twice adds it once. Null when that id is taken elsewhere.
 */
export async function addTyped(
  tx: Tx,
  listId: string,
  typed: { id?: string; text: string; quantity: number | null; unit: string | null; source: Item["source"]; addedBy: string },
): Promise<{ item: Item; isNew: boolean } | null> {
  if (typed.id) {
    const before = await findLine(tx, listId, typed.id);
    if (before) return { item: before.item, isNew: false };
  }
  const open = await tx.select().from(listItem).where(and(eq(listItem.listId, listId), eq(listItem.checked, false))).orderBy(asc(listItem.createdAt));
  const line = lineToJoin(typed, open);
  if (!line) {
    const [item] = await tx.insert(listItem).values({ ...typed, listId }).onConflictDoNothing({ target: listItem.id }).returning();
    return item ? { item, isNew: true } : null;
  }
  const [tracked] = await tx.select({ id: listItemContribution.id }).from(listItemContribution).where(eq(listItemContribution.listItemId, line.id)).limit(1);
  if (!tracked) {
    // Typed in by hand, so there's no record yet of where its amount came from.
    await tx.insert(listItemContribution).values({
      listItemId: line.id, source: line.source, quantity: line.quantity, unit: line.unit, addedBy: line.addedBy, createdAt: line.createdAt,
    });
  }
  const { text: _, ...part } = typed;
  const [added] = await tx
    .insert(listItemContribution)
    .values({ ...part, listItemId: line.id })
    .onConflictDoNothing({ target: listItemContribution.id })
    .returning({ id: listItemContribution.id });
  if (!added) return null;
  await recomputeItems(tx, [line.id]);
  const [item] = await tx.select().from(listItem).where(eq(listItem.id, line.id));
  return { item: item!, isNew: false };
}

/**
 * The line an id on someone's device stands for: the line itself, or the one it
 * joined on the server because somebody else had already added the same thing.
 * `partId` is set for the second.
 */
export async function findLine(tx: Pick<Tx, "select">, listId: string, id: string): Promise<{ item: Item; partId: string | null } | null> {
  const [own] = await tx.select().from(listItem).where(and(eq(listItem.id, id), eq(listItem.listId, listId)));
  if (own) return { item: own, partId: null };
  const [joined] = await tx
    .select({ item: listItem })
    .from(listItemContribution)
    .innerJoin(listItem, eq(listItem.id, listItemContribution.listItemId))
    .where(and(eq(listItemContribution.id, id), eq(listItem.listId, listId)));
  return joined ? { item: joined.item, partId: id } : null;
}
