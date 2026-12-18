import { canEdit, canManage, canView, ROLES, type Role, type Shareable, type Viewer } from "@homefarer/shared";
import { and, asc, eq, exists, inArray, or, type SQL } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import type { Db } from "./db";
import { itemShare, member } from "./db/schema";

/** A membership's role as stored (free text in the auth tables). Anything unknown gets the least access. */
export function asRole(role: string): Role {
  return (ROLES as readonly string[]).includes(role) ? (role as Role) : "child";
}

/**
 * Server side of the private-by-default rule. Every query for a shareable
 * table goes through `visibleTo` (for lists of records) or `loadAccess` (for
 * one record), so a route cannot forget the check.
 */

export async function loadViewer(db: Db, userId: string): Promise<Viewer> {
  const rows = await db
    .select({ householdId: member.organizationId, role: member.role })
    .from(member)
    .where(eq(member.userId, userId))
    // A person is in one household (auth.ts); if older data has more, the first joined is "theirs", every time.
    .orderBy(asc(member.createdAt));
  const memberships = new Map<string, Role>();
  for (const r of rows) {
    // Unknown roles get the least access.
    memberships.set(r.householdId, asRole(r.role));
  }
  return { userId, memberships };
}

interface ShareableColumns {
  id: PgColumn;
  ownerId: PgColumn;
  householdId: PgColumn;
  visibility: PgColumn;
}

/** SQL condition: rows of `table` the viewer may see. Mirrors canView in @homefarer/shared. */
export function visibleTo(db: Db, viewer: Viewer, itemType: string, table: PgTable & ShareableColumns): SQL {
  const households = [...viewer.memberships.keys()];
  const own = eq(table.ownerId, viewer.userId);
  if (households.length === 0) return own;

  const sharedWithViewer = exists(
    db
      .select({ one: itemShare.userId })
      .from(itemShare)
      .where(and(eq(itemShare.itemType, itemType), eq(itemShare.itemId, table.id), eq(itemShare.userId, viewer.userId))),
  );

  return or(
    own,
    and(
      inArray(table.householdId, households),
      or(eq(table.visibility, "household"), and(eq(table.visibility, "members"), sharedWithViewer)),
    ),
  )!;
}

export interface Access {
  view: boolean;
  edit: boolean;
  manage: boolean;
}

/** Access to one record, with the "members" share list loaded when needed. */
export async function loadAccess(
  db: Db,
  viewer: Viewer,
  itemType: string,
  item: Omit<Shareable, "sharedWith"> & { id: string },
): Promise<Access> {
  let sharedWith: string[] = [];
  if (item.visibility === "members") {
    const rows = await db
      .select({ userId: itemShare.userId })
      .from(itemShare)
      .where(and(eq(itemShare.itemType, itemType), eq(itemShare.itemId, item.id)));
    sharedWith = rows.map((r) => r.userId);
  }
  const full: Shareable = { ...item, sharedWith };
  return { view: canView(viewer, full), edit: canEdit(viewer, full), manage: canManage(viewer, full) };
}

/**
 * Everyone who can see the item right now: the owner, plus household members
 * or picked members depending on its visibility. Used to address live updates.
 */
export async function viewersOf(
  db: Db,
  itemType: string,
  item: { id: string; ownerId: string; householdId: string | null; visibility: Shareable["visibility"] },
): Promise<string[]> {
  const ids = new Set([item.ownerId]);
  if (item.householdId === null || item.visibility === "private") return [...ids];

  const members = await db
    .select({ userId: member.userId })
    .from(member)
    .where(eq(member.organizationId, item.householdId));
  const inHousehold = new Set(members.map((m) => m.userId));

  if (item.visibility === "household") {
    for (const id of inHousehold) ids.add(id);
  } else {
    const shares = await db
      .select({ userId: itemShare.userId })
      .from(itemShare)
      .where(and(eq(itemShare.itemType, itemType), eq(itemShare.itemId, item.id)));
    for (const s of shares) if (inHousehold.has(s.userId)) ids.add(s.userId);
  }
  return [...ids];
}
