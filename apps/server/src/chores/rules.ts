import type { Role } from "@homefarer/shared";
import { and, eq, inArray, sql, type SQL } from "drizzle-orm";

import type { AppEnv } from "../app";
import type { Db } from "../db";
import { chore, choreAssignment, householdPet, member } from "../db/schema";
import { notify } from "../live";

/**
 * Who may do what with chores, shared by the Chores tab's routes and the Home
 * assistant, so both follow the same rules: the owner and adults set chores
 * up, change and remove them, and pick anyone; the person doing a time (or
 * anyone, while nobody is on it) marks how it went.
 */

type Chore = typeof chore.$inferSelect;
type Viewer = AppEnv["Variables"]["viewer"];

export const manages = (role: Role | undefined) => role === "owner" || role === "adult";

export async function announce(db: Db, householdId: string) {
  const rows = await db.select({ userId: member.userId }).from(member).where(eq(member.organizationId, householdId));
  notify(
    rows.map((r) => r.userId),
    { type: "chores" },
  );
}

/** The same people, in any order. */
export const samePeople = (a: string[], b: string[]) => a.length === b.length && a.every((id) => b.includes(id));

/** A list of people as a Postgres text[], for comparing a whole list in SQL. */
export const peopleArray = (ids: string[]): SQL =>
  ids.length === 0 ? sql`'{}'::text[]` : sql`ARRAY[${sql.join(ids.map((id) => sql`${id}`), sql`, `)}]::text[]`;

/** Problems with who the chore is for: everyone on it must live there, the pet must be the household's. */
export async function checkPeople(db: Db, householdId: string, fields: { assigneeIds?: string[]; petId?: string | null }): Promise<string | null> {
  if (fields.assigneeIds?.length) {
    const found = await db
      .select({ userId: member.userId })
      .from(member)
      .where(and(eq(member.organizationId, householdId), inArray(member.userId, fields.assigneeIds)));
    if (found.length !== fields.assigneeIds.length) return "Only people in the household can be picked";
  }
  if (fields.petId) {
    const [p] = await db
      .select({ id: householdPet.id })
      .from(householdPet)
      .where(and(eq(householdPet.householdId, householdId), eq(householdPet.id, fields.petId)));
    if (!p) return "That pet isn't in the household";
  }
  return null;
}

/**
 * Whether the viewer may set how a time went: anyone doing it, the owner and
 * adults, or anyone while nobody is on it. A shared chore has one status, so
 * one person ticking it off marks it done for everyone on it.
 */
export function canSetStatus(viewer: Viewer, c: Chore, assigneeIds: string[]): boolean {
  return assigneeIds.length === 0 || assigneeIds.includes(viewer.userId) || manages(viewer.memberships.get(c.householdId));
}

/** Who does one time of a chore: that time's own people if they were picked, else the chore's usual people. */
export async function assigneesOn(db: Db, c: Chore, day: string): Promise<{ assigneeIds: string[]; reassigned: boolean }> {
  const [a] = await db
    .select({ assigneeIds: choreAssignment.assigneeIds })
    .from(choreAssignment)
    .where(and(eq(choreAssignment.choreId, c.id), eq(choreAssignment.day, day)));
  return a ? { assigneeIds: a.assigneeIds, reassigned: true } : { assigneeIds: c.assigneeIds, reassigned: false };
}

