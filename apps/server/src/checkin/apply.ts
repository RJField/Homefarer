import { formatAmount, ingredientKey, withoutCycleSpan } from "@homefarer/shared";
import { and, asc, eq, gte, inArray, isNull } from "drizzle-orm";

import type { Db } from "../db";
import { listItem, listItemContribution } from "../db/schema";
import { addIngredientsToList, recomputeItems } from "../lists/add-ingredients";
import { itemOrder } from "../lists/order";
import type { MyItem, Reply } from "./converse";
import type { WantedItem } from "./extract";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type OwnItem = MyItem & { itemId: string; contributionIds: string[] };
type Shown = { text: string; quantity: number | null; unit: string | null };

export function listNames(names: string[]): string {
  return names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

export function describe(items: Shown[]): string {
  return listNames(items.map((i) => [formatAmount(i.quantity, i.unit), i.text].filter(Boolean).join(" ")));
}

/**
 * What this person asked the assistant for on a list and could still change:
 * unticked lines with a part they said in the chat since `since`. `label`
 * tells the check-in (null) from the Home screen ("Home") apart.
 */
export async function ownItems(db: Db, opts: { listId: string; userId: string; since: Date; label: string | null }): Promise<OwnItem[]> {
  const rows = await db
    .select({
      contributionId: listItemContribution.id, itemId: listItem.id, text: listItem.text,
      quantity: listItemContribution.quantity, unit: listItemContribution.unit,
    })
    .from(listItemContribution)
    .innerJoin(listItem, eq(listItem.id, listItemContribution.listItemId))
    .where(
      and(
        eq(listItem.listId, opts.listId), eq(listItem.checked, false), eq(listItemContribution.source, "chat"),
        eq(listItemContribution.addedBy, opts.userId), gte(listItemContribution.createdAt, opts.since),
        opts.label === null ? isNull(listItemContribution.label) : eq(listItemContribution.label, opts.label),
      ),
    )
    .orderBy(asc(listItemContribution.createdAt));
  const items: OwnItem[] = [];
  for (const r of rows) {
    const same = items.find((i) => i.itemId === r.itemId);
    if (!same) {
      items.push({ ref: String(items.length + 1), itemId: r.itemId, text: r.text, quantity: r.quantity, unit: r.unit, contributionIds: [r.contributionId] });
      continue;
    }
    same.contributionIds.push(r.contributionId);
    // Several parts in the same unit add up; otherwise the amount is left out.
    if (same.quantity !== null && r.quantity !== null && same.unit === r.unit) same.quantity += r.quantity;
    else same.quantity = same.unit = null;
  }
  return items;
}

/** The rest of the list, unticked, as a shopper reads it. No names. */
export async function otherItems(db: Db, listId: string, skip: Set<string>): Promise<string[]> {
  const rows = await db
    .select({ id: listItem.id, text: listItem.text, quantity: listItem.quantity, unit: listItem.unit })
    .from(listItem)
    .where(and(eq(listItem.listId, listId), eq(listItem.checked, false)))
    .orderBy(...itemOrder);
  return rows.filter((r) => !skip.has(r.id)).map((r) => describe([r]));
}

const keyOf = (text: string) => ingredientKey(text.replace(/\s*\(.*\)\s*$/, ""));

/**
 * For the rules, which can't hold a conversation: things already on the list
 * (unticked) are left off when no amount was given, so "banana" twice is one
 * line. An amount is still added on top. The AI decides this for itself.
 */
export async function leaveOffListed(db: Db, listId: string, items: WantedItem[]): Promise<{ add: WantedItem[]; listed: string[] }> {
  if (items.length === 0) return { add: [], listed: [] };
  const rows = await db
    .select({ text: listItem.text })
    .from(listItem)
    .where(and(eq(listItem.listId, listId), eq(listItem.checked, false)));
  const onList = new Map(rows.map((r) => [keyOf(r.text), r.text]));
  const add: WantedItem[] = [];
  const listed: string[] = [];
  for (const i of items) {
    const there = onList.get(keyOf(i.text));
    if (there && i.quantity === null) listed.push(there);
    else add.push(i);
  }
  return { add, listed };
}

/** "Lemons is already on the list." */
export function alreadyListed(names: string[]): string {
  const text = `${listNames(names)} ${names.length === 1 ? "is" : "are"} already on the list.`;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export interface Applied {
  added: WantedItem[];
  changed: { was: OwnItem; now: WantedItem }[];
  removed: OwnItem[];
  /** Everything that went on the list, changed items' new versions too. */
  put: WantedItem[];
  /** "Added 2 lemons to Weekly groceries. Took milk off the list." or "" when nothing changed. */
  summary: string;
}

/**
 * Makes the list match what the assistant decided: adds, changes (this
 * person's part comes off the line and the new version goes on) and removals.
 * Other people's parts of a line are never touched. Run it in a transaction.
 */
export async function applyReply(
  tx: Tx,
  opts: { listId: string; listName: string; userId: string; reply: Reply; mine: OwnItem[]; label: string | null },
): Promise<Applied> {
  const byRef = new Map(opts.mine.map((m) => [m.ref, m]));
  const changed = opts.reply.change.flatMap((ch) => {
    const was = byRef.get(ch.ref);
    return was ? [{ was, now: ch.item }] : [];
  });
  const removed = opts.reply.remove.flatMap((ref) => byRef.get(ref) ?? []);
  const put = [...opts.reply.add, ...changed.map((ch) => ch.now)];

  const takeOff = [...removed, ...changed.map((ch) => ch.was)];
  if (takeOff.length > 0) {
    await tx.delete(listItemContribution).where(inArray(listItemContribution.id, takeOff.flatMap((m) => m.contributionIds)));
    await recomputeItems(tx, takeOff.map((m) => m.itemId));
  }
  if (put.length > 0) {
    await addIngredientsToList(tx, {
      listId: opts.listId, userId: opts.userId, source: "chat",
      batches: [{
        ingredients: put.map((i) => ({ name: i.text, quantity: i.quantity, unit: i.unit })), fromServings: 1, toServings: 1,
        origin: { addedBy: opts.userId, label: opts.label },
      }],
    });
  }

  const parts: string[] = [];
  if (opts.reply.add.length > 0) parts.push(`Added ${describe(opts.reply.add)} to ${withoutCycleSpan(opts.listName)}.`);
  if (changed.length > 0) parts.push(`Changed ${listNames(changed.map((ch) => `${describe([ch.was])} to ${describe([ch.now])}`))}.`);
  if (removed.length > 0) parts.push(`Took ${describe(removed)} off the list.`);
  return { added: opts.reply.add, changed, removed, put, summary: parts.join(" ") };
}
