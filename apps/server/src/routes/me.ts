import { eq, inArray } from "drizzle-orm";
import { Hono } from "hono";
import type { AppEnv } from "../app";
import { householdPet, member, organization, user } from "../db/schema";

/** The signed-in user, their households and who else is in them (for sharing), pets included. */
export const me = new Hono<AppEnv>().get("/", async (c) => {
  const { db, viewer } = c.var;
  const [self] = await db
    .select({ id: user.id, name: user.name, email: user.email })
    .from(user)
    .where(eq(user.id, viewer.userId));

  const householdIds = [...viewer.memberships.keys()];
  if (householdIds.length === 0) return c.json({ user: self, households: [] });

  const [households, members, pets] = await Promise.all([
    db
      .select({ id: organization.id, name: organization.name })
      .from(organization)
      .where(inArray(organization.id, householdIds)),
    db
      .select({ householdId: member.organizationId, userId: user.id, name: user.name, role: member.role })
      .from(member)
      .innerJoin(user, eq(user.id, member.userId))
      .where(inArray(member.organizationId, householdIds)),
    db
      .select({ householdId: householdPet.householdId, id: householdPet.id, name: householdPet.name })
      .from(householdPet)
      .where(inArray(householdPet.householdId, householdIds))
      .orderBy(householdPet.createdAt),
  ]);

  return c.json({
    user: self,
    households: households.map((h) => ({
      ...h,
      role: viewer.memberships.get(h.id),
      members: members
        .filter((m) => m.householdId === h.id)
        .map(({ userId, name, role }) => ({ userId, name, role })),
      // Pets have no account; they're listed after the people.
      pets: pets.filter((p) => p.householdId === h.id).map(({ id, name }) => ({ id, name })),
    })),
  });
});
