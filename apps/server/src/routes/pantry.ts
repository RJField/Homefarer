import {
  pantryItemSchema, pantryKey, putAwaySchema, stockAmount, updatePantryItemSchema,
} from "@homefarer/shared";
import { and, asc, eq, inArray } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";

import { loadAccess, viewersOf } from "../access";
import type { AppEnv } from "../app";
import type { Db } from "../db";
import { listItem, member, pantryItem, shoppingList } from "../db/schema";
import { groceryListFor } from "../lists/meal-groceries";
import { notify } from "../live";

type Viewer = AppEnv["Variables"]["viewer"];
type Row = typeof pantryItem.$inferSelect;

function householdOf(viewer: Viewer): string | undefined {
  return [...viewer.memberships.keys()][0];
}

export function pantryView(r: Row) {
  return {
    id: r.id, name: r.name, quantity: r.quantity, unit: r.unit, staple: r.staple, inStock: r.inStock, useBy: r.useBy,
    updatedAt: r.updatedAt,
  };
}

/** The household's pantry, for the plan and the recipe pages. */
export async function loadPantry(db: Db, householdId: string): Promise<Row[]> {
  return db.select().from(pantryItem).where(eq(pantryItem.householdId, householdId)).orderBy(asc(pantryItem.name));
}

async function tellHousehold(db: Db, householdId: string) {
  const rows = await db.select({ userId: member.userId }).from(member).where(eq(member.organizationId, householdId));
  notify(rows.map((r) => r.userId), { type: "pantry" });
}

async function tellList(db: Db, listId: string) {
  const list = await db.query.shoppingList.findFirst({ where: eq(shoppingList.id, listId) });
  if (list) notify(await viewersOf(db, "shopping_list", list), { type: "list", id: list.id });
}

/**
 * Puts something in the pantry, or more of it: one line per thing, so buying
 * rice when there's rice tops up the line. A staple that ran out is back in stock.
 */
async function stock(
  db: Db,
  householdId: string,
  userId: string,
  input: { name: string; quantity: number | null; unit: string | null; staple?: boolean; useBy?: string | null },
): Promise<Row> {
  const key = pantryKey(input.name);
  const before = await db.query.pantryItem.findFirst({ where: and(eq(pantryItem.householdId, householdId), eq(pantryItem.key, key)) });
  const amount = stockAmount(before ?? null, input);
  if (before) {
    const [row] = await db
      .update(pantryItem)
      .set({
        ...amount, inStock: true, updatedBy: userId,
        staple: input.staple || before.staple,
        // The older things go off first, so an earlier use-by stays.
        useBy: [before.useBy, input.useBy].filter((d): d is string => Boolean(d)).sort()[0] ?? null,
      })
      .where(eq(pantryItem.id, before.id))
      .returning();
    return row!;
  }
  const [row] = await db
    .insert(pantryItem)
    .values({
      // "parmesan" from a recipe reads as "Parmesan" in the pantry.
      householdId, name: input.name.charAt(0).toUpperCase() + input.name.slice(1), key, ...amount, staple: input.staple ?? false, useBy: input.useBy ?? null,
      updatedBy: userId,
    })
    .returning();
  return row!;
}

/** Puts a staple that ran out on the household's grocery list, unless it's on there already. Returns the list's name. */
async function restock(db: Db, viewer: Viewer, item: Row): Promise<string | null> {
  const list = await groceryListFor(db, viewer, { householdId: item.householdId, visibility: "household" });
  if (!list) return null;
  const open = await db
    .select({ text: listItem.text })
    .from(listItem)
    .where(and(eq(listItem.listId, list.id), eq(listItem.checked, false)));
  if (!open.some((o) => pantryKey(o.text) === item.key)) {
    await db.insert(listItem).values({ listId: list.id, text: item.name, addedBy: viewer.userId, source: "manual" });
    await db.update(shoppingList).set({ updatedAt: new Date() }).where(eq(shoppingList.id, list.id));
    await tellList(db, list.id);
  }
  return list.name;
}

/**
 * The household pantry: what's at home. Everyone in the household sees and
 * changes it. Things come in when the shopper puts away what they bought, or
 * by hand; they go when someone uses them up.
 */
export const pantry = new Hono<AppEnv>()
  .get("/", async (c) => {
    const { db, viewer } = c.var;
    const householdId = householdOf(viewer);
    if (!householdId) return c.json([]);
    return c.json((await loadPantry(db, householdId)).map(pantryView));
  })

  .post("/", async (c) => {
    const { db, viewer } = c.var;
    const householdId = householdOf(viewer);
    if (!householdId) return c.json({ error: "Set up a household first" }, 404);
    const input = pantryItemSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!input.success) return c.json({ error: "Say what's in the pantry" }, 400);
    const row = await stock(db, householdId, viewer.userId, input.data);
    await tellHousehold(db, householdId);
    return c.json(pantryView(row), 201);
  })

  .patch("/:id", async (c) => {
    const { db, viewer } = c.var;
    const householdId = householdOf(viewer);
    const id = c.req.param("id");
    if (!householdId || !z.uuid().safeParse(id).success) return c.json({ error: "Not found" }, 404);
    const input = updatePantryItemSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!input.success) return c.json({ error: z.treeifyError(input.error) }, 400);
    const where = and(eq(pantryItem.id, id), eq(pantryItem.householdId, householdId));
    const change = { ...input.data, ...(input.data.name ? { key: pantryKey(input.data.name) } : {}) };
    if (change.key) {
      const clash = await db.query.pantryItem.findFirst({ where: and(eq(pantryItem.householdId, householdId), eq(pantryItem.key, change.key)) });
      if (clash && clash.id !== id) return c.json({ error: `${clash.name} is in the pantry already` }, 409);
    }
    const [row] = await db.update(pantryItem).set({ ...change, updatedBy: viewer.userId }).where(where).returning();
    if (!row) return c.json({ error: "Not found" }, 404);
    await tellHousehold(db, householdId);
    return c.json(pantryView(row));
  })

  /**
   * It's used up. A staple stays on the pantry, out of stock, and goes on the
   * household's grocery list; anything else is simply gone.
   */
  .post("/:id/used-up", async (c) => {
    const { db, viewer } = c.var;
    const householdId = householdOf(viewer);
    const id = c.req.param("id");
    if (!householdId || !z.uuid().safeParse(id).success) return c.json({ error: "Not found" }, 404);
    const item = await db.query.pantryItem.findFirst({ where: and(eq(pantryItem.id, id), eq(pantryItem.householdId, householdId)) });
    if (!item) return c.json({ error: "Not found" }, 404);
    if (!item.staple) {
      await db.delete(pantryItem).where(eq(pantryItem.id, item.id));
      await tellHousehold(db, householdId);
      return c.json({ item: null, listName: null });
    }
    const [row] = await db
      .update(pantryItem)
      .set({ inStock: false, quantity: null, unit: null, useBy: null, updatedBy: viewer.userId })
      .where(eq(pantryItem.id, item.id))
      .returning();
    const listName = await restock(db, viewer, row!);
    await tellHousehold(db, householdId);
    return c.json({ item: pantryView(row!), listName });
  })

  .delete("/:id", async (c) => {
    const { db, viewer } = c.var;
    const householdId = householdOf(viewer);
    const id = c.req.param("id");
    if (!householdId || !z.uuid().safeParse(id).success) return c.json({ error: "Not found" }, 404);
    await db.delete(pantryItem).where(and(eq(pantryItem.id, id), eq(pantryItem.householdId, householdId)));
    await tellHousehold(db, householdId);
    return c.body(null, 204);
  })

  /**
   * Back from the shop: ticked things go from their lists into the pantry,
   * amounts and all. Only ticked lines on lists the person can change move;
   * anything else is left where it is.
   */
  .post("/put-away", async (c) => {
    const { db, viewer } = c.var;
    const householdId = householdOf(viewer);
    if (!householdId) return c.json({ error: "Set up a household first" }, 404);
    const input = putAwaySchema.safeParse(await c.req.json().catch(() => undefined));
    if (!input.success) return c.json({ error: "Pick what to put away" }, 400);
    const items = await db
      .select()
      .from(listItem)
      .where(and(inArray(listItem.id, input.data.itemIds), eq(listItem.checked, true)));
    const listIds = [...new Set(items.map((i) => i.listId))];
    const lists = listIds.length ? await db.select().from(shoppingList).where(inArray(shoppingList.id, listIds)) : [];
    const editable = new Set<string>();
    for (const l of lists) if ((await loadAccess(db, viewer, "shopping_list", l)).edit) editable.add(l.id);
    const moving = items.filter((i) => editable.has(i.listId));
    for (const i of moving) await stock(db, householdId, viewer.userId, { name: i.text, quantity: i.quantity, unit: i.unit });
    if (moving.length > 0) {
      await db.delete(listItem).where(inArray(listItem.id, moving.map((i) => i.id)));
      for (const listId of new Set(moving.map((i) => i.listId))) {
        await db.update(shoppingList).set({ updatedAt: new Date() }).where(eq(shoppingList.id, listId));
        await tellList(db, listId);
      }
      await tellHousehold(db, householdId);
    }
    return c.json({ putAway: moving.length });
  });
