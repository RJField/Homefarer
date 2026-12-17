import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";

import type { AppEnv } from "../app";
import { householdPet } from "../db/schema";

const addSchema = z.object({
  householdId: z.string().min(1),
  name: z.string().trim().min(1).max(60),
});

/**
 * Pets in a household. They have no account, no email and no invite: just a
 * name. The owner and adults add and remove them; everyone sees them in /api/me.
 */
export const pets = new Hono<AppEnv>()
  .post("/", async (c) => {
    const { db, viewer } = c.var;
    const input = addSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!input.success) return c.json({ error: "Give the pet a name" }, 400);
    const { householdId, name } = input.data;
    const role = viewer.memberships.get(householdId);
    if (!role) return c.json({ error: "Not found" }, 404);
    if (role === "child") return c.json({ error: "Only adults can add pets" }, 403);
    const [row] = await db
      .insert(householdPet)
      .values({ householdId, name, addedBy: viewer.userId })
      .returning({ id: householdPet.id, name: householdPet.name });
    return c.json(row, 201);
  })

  .delete("/:id", async (c) => {
    const { db, viewer } = c.var;
    const id = c.req.param("id");
    if (!z.uuid().safeParse(id).success) return c.json({ error: "Not found" }, 404);
    const [pet] = await db.select({ householdId: householdPet.householdId }).from(householdPet).where(eq(householdPet.id, id));
    if (!pet) return c.json({ error: "Not found" }, 404);
    if (viewer.memberships.get(pet.householdId) === "child") return c.json({ error: "Only adults can remove pets" }, 403);
    await db.delete(householdPet).where(eq(householdPet.id, id));
    return c.body(null, 204);
  });
