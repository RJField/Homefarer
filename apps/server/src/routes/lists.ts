import {
  createListItemSchema, createShoppingListSchema, updateListItemSchema, visibilitySchema,
} from "@homefarer/shared";
import { and, asc, count, desc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { loadAccess, viewersOf, visibleTo } from "../access";
import { notify } from "../live";
import type { AppEnv } from "../app";
import { itemShare, listItem, shoppingList } from "../db/schema";
import { tripItemTicked } from "./trips";

const ITEM_TYPE = "shopping_list";

type ListRow = typeof shoppingList.$inferSelect;

/** Tells everyone who can see the list that it changed. */
async function announce(db: Parameters<typeof viewersOf>[0], list: ListRow, extra: string[] = []) {
  const viewers = await viewersOf(db, ITEM_TYPE, list);
  notify([...viewers, ...extra], { type: "list", id: list.id });
}

const shareSchema = z
  .object({
    householdId: z.string().nullable(),
    visibility: visibilitySchema,
    sharedWith: z.array(z.string()).default([]),
  })
  .refine((s) => s.visibility === "private" || s.householdId !== null, {
    message: "Sharing needs a household",
  });

async function parse<T extends z.ZodType>(schema: T, req: Request): Promise<z.infer<T> | z.ZodError> {
  const body = await req.json().catch(() => undefined);
  const result = schema.safeParse(body);
  return result.success ? result.data : result.error;
}

export const lists = new Hono<AppEnv>()
  .get("/", async (c) => {
    const { db, viewer } = c.var;
    const openItems = db
      .select({ listId: listItem.listId, count: count().as("open_items") })
      .from(listItem)
      .where(eq(listItem.checked, false))
      .groupBy(listItem.listId)
      .as("open_items");
    const rows = await db
      .select({ list: shoppingList, openItems: openItems.count })
      .from(shoppingList)
      .leftJoin(openItems, eq(openItems.listId, shoppingList.id))
      .where(visibleTo(db, viewer, ITEM_TYPE, shoppingList))
      .orderBy(desc(shoppingList.updatedAt));
    return c.json(rows.map((r) => ({ ...r.list, openItems: r.openItems ?? 0 })));
  })

  .post("/", async (c) => {
    const { db, viewer } = c.var;
    const input = await parse(createShoppingListSchema, c.req.raw);
    if (input instanceof z.ZodError) return c.json({ error: z.treeifyError(input) }, 400);
    if (input.householdId !== null && !viewer.memberships.has(input.householdId)) {
      return c.json({ error: "Not a member of that household" }, 403);
    }
    if (input.visibility !== "private" && input.householdId === null) {
      return c.json({ error: "Sharing needs a household" }, 400);
    }
    const [row] = await db.insert(shoppingList).values({ ...input, ownerId: viewer.userId }).returning();
    await announce(db, row!);
    return c.json(row, 201);
  })

  .get("/:id", async (c) => {
    const { db, viewer } = c.var;
    const list = await db.query.shoppingList.findFirst({ where: eq(shoppingList.id, c.req.param("id")) });
    // Same answer for "missing" and "not yours", so ids reveal nothing.
    if (!list || !(await loadAccess(db, viewer, ITEM_TYPE, list)).view) return c.json({ error: "Not found" }, 404);
    const items = await db
      .select()
      .from(listItem)
      .where(eq(listItem.listId, list.id))
      .orderBy(asc(listItem.checked), asc(listItem.createdAt));
    const shares = await db
      .select({ userId: itemShare.userId })
      .from(itemShare)
      .where(and(eq(itemShare.itemType, ITEM_TYPE), eq(itemShare.itemId, list.id)));
    return c.json({ ...list, sharedWith: shares.map((s) => s.userId), items });
  })

  .put("/:id/sharing", async (c) => {
    const { db, viewer } = c.var;
    const list = await db.query.shoppingList.findFirst({ where: eq(shoppingList.id, c.req.param("id")) });
    if (!list || !(await loadAccess(db, viewer, ITEM_TYPE, list)).view) return c.json({ error: "Not found" }, 404);
    if (list.ownerId !== viewer.userId) return c.json({ error: "Only the owner can change sharing" }, 403);
    const input = await parse(shareSchema, c.req.raw);
    if (input instanceof z.ZodError) return c.json({ error: z.treeifyError(input) }, 400);
    if (input.householdId !== null && !viewer.memberships.has(input.householdId)) {
      return c.json({ error: "Not a member of that household" }, 403);
    }
    const before = await viewersOf(db, ITEM_TYPE, list);
    const updated = await db.transaction(async (tx) => {
      await tx.delete(itemShare).where(and(eq(itemShare.itemType, ITEM_TYPE), eq(itemShare.itemId, list.id)));
      if (input.visibility === "members" && input.sharedWith.length > 0) {
        await tx
          .insert(itemShare)
          .values(input.sharedWith.map((userId) => ({ itemType: ITEM_TYPE, itemId: list.id, userId })));
      }
      const [row] = await tx
        .update(shoppingList)
        .set({ householdId: input.householdId, visibility: input.visibility })
        .where(eq(shoppingList.id, list.id))
        .returning();
      return row;
    });
    // People who just lost access hear about it too, so the list leaves their screen.
    await announce(db, updated!, before);
    return c.json(updated);
  })

  .delete("/:id", async (c) => {
    const { db, viewer } = c.var;
    const list = await db.query.shoppingList.findFirst({ where: eq(shoppingList.id, c.req.param("id")) });
    const access = list && (await loadAccess(db, viewer, ITEM_TYPE, list));
    if (!list || !access?.view) return c.json({ error: "Not found" }, 404);
    if (!access.manage) return c.json({ error: "Not allowed" }, 403);
    const viewers = await viewersOf(db, ITEM_TYPE, list);
    await db.delete(shoppingList).where(eq(shoppingList.id, list.id));
    await db.delete(itemShare).where(and(eq(itemShare.itemType, ITEM_TYPE), eq(itemShare.itemId, list.id)));
    notify(viewers, { type: "list", id: list.id });
    return c.body(null, 204);
  })

  .post("/:id/items", async (c) => {
    const { db, viewer } = c.var;
    const list = await db.query.shoppingList.findFirst({ where: eq(shoppingList.id, c.req.param("id")) });
    const access = list && (await loadAccess(db, viewer, ITEM_TYPE, list));
    if (!list || !access?.edit) return c.json({ error: "Not found" }, 404);
    const input = await parse(createListItemSchema, c.req.raw);
    if (input instanceof z.ZodError) return c.json({ error: z.treeifyError(input) }, 400);
    const [row] = await db
      .insert(listItem)
      .values({ ...input, listId: list.id, addedBy: viewer.userId })
      .onConflictDoNothing({ target: listItem.id })
      .returning();
    if (!row) {
      // Sent before (an offline edit replayed): return what is stored, if it belongs to this list.
      const existing = await db.query.listItem.findFirst({
        where: and(eq(listItem.id, input.id!), eq(listItem.listId, list.id)),
      });
      return existing ? c.json(existing, 200) : c.json({ error: "Item id already used" }, 409);
    }
    await db.update(shoppingList).set({ updatedAt: new Date() }).where(eq(shoppingList.id, list.id));
    await announce(db, list);
    return c.json(row, 201);
  })

  .patch("/:id/items/:itemId", async (c) => {
    const { db, viewer } = c.var;
    const list = await db.query.shoppingList.findFirst({ where: eq(shoppingList.id, c.req.param("id")) });
    const access = list && (await loadAccess(db, viewer, ITEM_TYPE, list));
    if (!list || !access?.edit) return c.json({ error: "Not found" }, 404);
    const input = await parse(updateListItemSchema, c.req.raw);
    if (input instanceof z.ZodError) return c.json({ error: z.treeifyError(input) }, 400);
    const where = and(eq(listItem.id, c.req.param("itemId")), eq(listItem.listId, list.id));
    const before = await db.query.listItem.findFirst({ where });
    if (!before) return c.json({ error: "Not found" }, 404);
    const ticked = input.checked !== undefined && input.checked !== before.checked;
    const [row] = await db
      .update(listItem)
      .set(ticked ? { ...input, checkedBy: input.checked ? viewer.userId : null, checkedAt: input.checked ? new Date() : null } : input)
      .where(where)
      .returning();
    if (!row) return c.json({ error: "Not found" }, 404);
    if (ticked) await tripItemTicked(db, viewer, list, row);
    await announce(db, list);
    return c.json(row);
  })

  .delete("/:id/items/:itemId", async (c) => {
    const { db, viewer } = c.var;
    const list = await db.query.shoppingList.findFirst({ where: eq(shoppingList.id, c.req.param("id")) });
    const access = list && (await loadAccess(db, viewer, ITEM_TYPE, list));
    if (!list || !access?.edit) return c.json({ error: "Not found" }, 404);
    await db.delete(listItem).where(and(eq(listItem.id, c.req.param("itemId")), eq(listItem.listId, list.id)));
    await announce(db, list);
    return c.body(null, 204);
  });
