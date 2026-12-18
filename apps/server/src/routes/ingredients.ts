import { addIngredientCategorySchema, categoryKey } from "@homefarer/shared";
import { and, asc, eq, sql } from "drizzle-orm";
import { Hono } from "hono";

import type { AppEnv } from "../app";
import type { Db } from "../db";
import { householdIngredient, member } from "../db/schema";
import { notify } from "../live";

function householdOf(viewer: AppEnv["Variables"]["viewer"]): string | undefined {
  return [...viewer.memberships.keys()][0];
}

/** A household's ingredient categories, such as its staples, by name. */
export async function householdCategories(db: Db, householdId: string) {
  return db
    .select({ key: householdIngredient.key, name: householdIngredient.name, category: householdIngredient.category })
    .from(householdIngredient)
    .where(eq(householdIngredient.householdId, householdId))
    .orderBy(asc(householdIngredient.name));
}

async function tellHousehold(db: Db, householdId: string) {
  const rows = await db.select({ userId: member.userId }).from(member).where(eq(member.organizationId, householdId));
  notify(rows.map((r) => r.userId), { type: "staples" });
}

/**
 * Ingredient categories: what the household says about an ingredient once,
 * for every recipe. For now that's "staple": always kept at home, left off
 * the grocery list, and checked in the weekly check-in. Everyone in the
 * household sees them; only the owner adds or removes one.
 */
export const ingredients = new Hono<AppEnv>()
  .get("/", async (c) => {
    const { db, viewer } = c.var;
    const householdId = householdOf(viewer);
    return c.json(householdId ? await householdCategories(db, householdId) : []);
  })

  .post("/", async (c) => {
    const { db, viewer } = c.var;
    const householdId = householdOf(viewer);
    if (!householdId) return c.json({ error: "Set up a household first" }, 404);
    if (viewer.memberships.get(householdId) !== "owner") return c.json({ error: "Only the adult who runs the household can change staples" }, 403);
    const input = addIngredientCategorySchema.safeParse(await c.req.json().catch(() => undefined));
    if (!input.success) return c.json({ error: "Name one or more ingredients" }, 400);
    const byKey = new Map(input.data.names.map((n) => [categoryKey(n), n.charAt(0).toUpperCase() + n.slice(1)]));
    byKey.delete("");
    if (byKey.size === 0) return c.json({ error: "Name one or more ingredients" }, 400);
    await db
      .insert(householdIngredient)
      .values([...byKey].map(([key, name]) => ({ householdId, key, name, category: input.data.category, addedBy: viewer.userId })))
      .onConflictDoUpdate({
        target: [householdIngredient.householdId, householdIngredient.key],
        set: { category: sql`excluded.category`, addedBy: viewer.userId },
      });
    await tellHousehold(db, householdId);
    return c.json(await householdCategories(db, householdId), 201);
  })

  .delete("/:key", async (c) => {
    const { db, viewer } = c.var;
    const householdId = householdOf(viewer);
    if (!householdId) return c.json({ error: "Not found" }, 404);
    if (viewer.memberships.get(householdId) !== "owner") return c.json({ error: "Only the adult who runs the household can change staples" }, 403);
    const key = decodeURIComponent(c.req.param("key"));
    await db.delete(householdIngredient).where(and(eq(householdIngredient.householdId, householdId), eq(householdIngredient.key, key)));
    await tellHousehold(db, householdId);
    return c.body(null, 204);
  });
