import { householdCast, type Viewer } from "@homefarer/shared";
import { asc, eq, inArray } from "drizzle-orm";

import type { Db } from "../db";
import { householdPet, member, organization, user, userAvatar } from "../db/schema";
import type { CookbookFamily } from "./cookbook";

/**
 * The family to draw into exported recipes: for each recipe, the household
 * it belongs to when the viewer is in it, otherwise the viewer's own
 * household. Someone without a household is drawn on their own.
 */
export async function exportFamilies(
  db: Db,
  viewer: Viewer,
): Promise<(r: { householdId?: string | null }) => CookbookFamily> {
  const householdIds = [...viewer.memberships.keys()];
  if (householdIds.length === 0) {
    const [self] = await db
      .select({ userId: user.id, name: user.name, avatar: userAvatar.avatar })
      .from(user)
      .leftJoin(userAvatar, eq(userAvatar.userId, user.id))
      .where(eq(user.id, viewer.userId));
    const alone: CookbookFamily = { householdName: null, cast: self ? householdCast([self]) : [] };
    return () => alone;
  }

  const [households, people, pets] = await Promise.all([
    db.select({ id: organization.id, name: organization.name }).from(organization).where(inArray(organization.id, householdIds)),
    db
      .select({ householdId: member.organizationId, userId: user.id, name: user.name, role: member.role, avatar: userAvatar.avatar })
      .from(member)
      .innerJoin(user, eq(user.id, member.userId))
      .leftJoin(userAvatar, eq(userAvatar.userId, user.id))
      .where(inArray(member.organizationId, householdIds))
      .orderBy(asc(member.createdAt), asc(user.name)),
    db
      .select({ householdId: householdPet.householdId, id: householdPet.id, name: householdPet.name, avatar: householdPet.avatar })
      .from(householdPet)
      .where(inArray(householdPet.householdId, householdIds))
      .orderBy(asc(householdPet.createdAt)),
  ]);
  const families = new Map<string, CookbookFamily>(
    households.map((h) => [
      h.id,
      {
        householdName: h.name,
        cast: householdCast(
          people.filter((p) => p.householdId === h.id),
          pets.filter((p) => p.householdId === h.id),
        ),
        roles: Object.fromEntries(people.filter((p) => p.householdId === h.id).map((p) => [p.userId, p.role])),
      },
    ]),
  );
  const fallback = families.get(householdIds[0]!) ?? { householdName: null, cast: [] };
  return (r) => (r.householdId && families.get(r.householdId)) || fallback;
}
