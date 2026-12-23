import { categoryKey } from "@homefarer/shared";
import { and, eq, gt } from "drizzle-orm";

import type { AppEnv } from "../app";
import type { Db } from "../db";
import { listItem, purchase, shoppingList } from "../db/schema";

type Viewer = AppEnv["Variables"]["viewer"];
type Item = typeof listItem.$inferSelect;
type List = typeof shoppingList.$inferSelect;

/** Unticked this soon, it was a slip or it wasn't in the shop. Later, it's wanted again, and it was still bought. */
const SLIP_MS = 12 * 60 * 60 * 1000;

/**
 * Keeps the household's purchase history as things are ticked and unticked.
 * Only for lists the whole household sees: what someone buys from a private
 * list, or one shared with a few people, is nobody else's to know.
 */
export async function noteTick(db: Db, viewer: Viewer, list: List, item: Item): Promise<void> {
  if (list.householdId === null || list.visibility !== "household") return;
  // Ticked, unticked and ticked again in one shop is one purchase.
  await db.delete(purchase).where(and(eq(purchase.listItemId, item.id), gt(purchase.boughtAt, new Date(Date.now() - SLIP_MS))));
  const key = categoryKey(item.text);
  if (!item.checked || !key) return;
  await db.insert(purchase).values({
    householdId: list.householdId, listItemId: item.id, key, name: item.text,
    quantity: item.quantity, unit: item.unit, boughtBy: viewer.userId,
  });
}
