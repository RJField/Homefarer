import { avatarSchema, PERSON_KINDS, type Avatar } from "@homefarer/shared";
import { eq, inArray } from "drizzle-orm";
import { Hono } from "hono";
import { currentAi } from "../ai/current";
import type { AppEnv } from "../app";
import { householdPet, member, organization, user, userAvatar } from "../db/schema";

/**
 * The signed-in user, their households and who else is in them (for sharing),
 * pets included, and whether this server has an AI set up. Everyone comes
 * with their avatar, or null if they haven't picked one (the app then draws a
 * default from their id).
 */
export const me = new Hono<AppEnv>()
  .get("/", async (c) => {
    const { db, viewer } = c.var;
    const [self] = await db
      .select({ id: user.id, name: user.name, email: user.email, avatar: userAvatar.avatar })
      .from(user)
      .leftJoin(userAvatar, eq(userAvatar.userId, user.id))
      .where(eq(user.id, viewer.userId));

    const householdIds = [...viewer.memberships.keys()];
    const ai = currentAi() !== null;
    if (householdIds.length === 0) return c.json({ user: self, households: [], ai });

    const [households, members, pets] = await Promise.all([
      db
        .select({ id: organization.id, name: organization.name })
        .from(organization)
        .where(inArray(organization.id, householdIds)),
      db
        .select({ householdId: member.organizationId, userId: user.id, name: user.name, role: member.role, avatar: userAvatar.avatar })
        .from(member)
        .innerJoin(user, eq(user.id, member.userId))
        .leftJoin(userAvatar, eq(userAvatar.userId, user.id))
        .where(inArray(member.organizationId, householdIds)),
      db
        .select({ householdId: householdPet.householdId, id: householdPet.id, name: householdPet.name, avatar: householdPet.avatar })
        .from(householdPet)
        .where(inArray(householdPet.householdId, householdIds))
        .orderBy(householdPet.createdAt),
    ]);

    return c.json({
      user: self,
      ai,
      households: households.map((h) => ({
        ...h,
        role: viewer.memberships.get(h.id),
        members: members
          .filter((m) => m.householdId === h.id)
          .map(({ userId, name, role, avatar }) => ({ userId, name, role, avatar })),
        // Pets have no account; they're listed after the people.
        pets: pets.filter((p) => p.householdId === h.id).map(({ id, name, avatar }) => ({ id, name, avatar })),
      })),
    });
  })

  /** Pick or change your own avatar. People are a grown-up or a kid shape. */
  .put("/avatar", async (c) => {
    const { db, viewer } = c.var;
    const input = avatarSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!input.success || !(PERSON_KINDS as readonly string[]).includes(input.data.kind)) {
      return c.json({ error: "That avatar isn't one we can draw" }, 400);
    }
    const avatar: Avatar = input.data;
    await db
      .insert(userAvatar)
      .values({ userId: viewer.userId, avatar })
      .onConflictDoUpdate({ target: userAvatar.userId, set: { avatar, updatedAt: new Date() } });
    return c.json({ avatar });
  });
