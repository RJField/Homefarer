import { eq } from "drizzle-orm";

import type { Db } from "../db";
import { shoppingList } from "../db/schema";

type ListRow = typeof shoppingList.$inferSelect;

/**
 * Brings an archived list back when something is added to it, such as an
 * edit made offline before it was archived, or a recipe added from a screen
 * that hadn't caught up. Nothing goes onto a list nobody can see.
 */
export async function restoreForAdding(db: Pick<Db, "update">, list: ListRow): Promise<ListRow> {
  if (!list.archivedAt) return list;
  const [row] = await db.update(shoppingList).set({ archivedAt: null }).where(eq(shoppingList.id, list.id)).returning();
  return row ?? { ...list, archivedAt: null };
}
