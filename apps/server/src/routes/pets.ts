import { avatarSchema, PET_KINDS } from "@homefarer/shared";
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
 * name and an avatar. The owner adds and removes them and picks their avatar;
 * everyone sees them in /api/me.
 */
export const pets = new Hono<AppEnv>()
  .post("/", async (c) => {
    const { db, viewer } = c.var;
    const input = addSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!input.success) return c.json({ error: "Give the pet a name" }, 400);
    const { householdId, name } = input.data;
    const role = viewer.memberships.get(householdId);
    if (!role) return c.json({ error: "Not found" }, 404);
    if (role !== "owner") return c.json({ error: "Only the adult who runs the household can add pets" }, 403);
    const [row] = await db
      .insert(householdPet)
      .values({ householdId, name, addedBy: viewer.userId })
      .returning({ id: householdPet.id, name: householdPet.name, avatar: householdPet.avatar });
    return c.json(row, 201);
  })

  .put("/:id/avatar", async (c) => {
    const { db, viewer } = c.var;
    const id = c.req.param("id");
    if (!z.uuid().safeParse(id).success) return c.json({ error: "Not found" }, 404);
    const input = avatarSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!input.success || !(PET_KINDS as readonly string[]).includes(input.data.kind)) {
      return c.json({ error: "A pet's avatar is a dog or a cat" }, 400);
    }
    const [pet] = await db.select({ householdId: householdPet.householdId }).from(householdPet).where(eq(householdPet.id, id));
    if (!pet) return c.json({ error: "Not found" }, 404);
    const role = viewer.memberships.get(pet.householdId);
    if (!role) return c.json({ error: "Not found" }, 404);
    if (role !== "owner") return c.json({ error: "Only the adult who runs the household can change a pet's avatar" }, 403);
    await db.update(householdPet).set({ avatar: input.data }).where(eq(householdPet.id, id));
    return c.json({ avatar: input.data });
  })

  .delete("/:id", async (c) => {
    const { db, viewer } = c.var;
    const id = c.req.param("id");
    if (!z.uuid().safeParse(id).success) return c.json({ error: "Not found" }, 404);
    const [pet] = await db.select({ householdId: householdPet.householdId }).from(householdPet).where(eq(householdPet.id, id));
    if (!pet) return c.json({ error: "Not found" }, 404);
    const role = viewer.memberships.get(pet.householdId);
    if (!role) return c.json({ error: "Not found" }, 404);
    if (role !== "owner") return c.json({ error: "Only the adult who runs the household can remove pets" }, 403);
    await db.delete(householdPet).where(eq(householdPet.id, id));
    return c.body(null, 204);
  });
