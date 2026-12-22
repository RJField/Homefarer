import { spokenDay, type Nudge } from "@homefarer/shared";
import { and, eq, inArray } from "drizzle-orm";

import { viewersOf } from "../access";
import type { Db } from "../db";
import { afterCommit, systemDb } from "../db/request";
import { householdEvent, organization, outsideContact, textRequest, user } from "../db/schema";
import { notify } from "../live";
import { inBackground, sendText } from "./send";
import { addDays, momentOf } from "./time";

export type TextRequestRow = typeof textRequest.$inferSelect;

export const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;

/** Refreshes the calendar of everyone who can see the event. */
export async function tellAboutRequest(requestId: string) {
  const [row] = await systemDb
    .select({ ev: householdEvent })
    .from(textRequest)
    .innerJoin(householdEvent, eq(householdEvent.id, textRequest.eventId))
    .where(eq(textRequest.id, requestId));
  if (row) notify(await viewersOf(systemDb, "event", row.ev), { type: "events" });
}

/** When to remind someone who says yes, or null. */
export function nudgeTime(nudge: Nudge, e: { day: string; startTime: string | null }, timeZone: string): Date | null {
  if (nudge === "none") return null;
  if (nudge === "evening") return momentOf(addDays(e.day, -1), "18:00", timeZone);
  return e.startTime ? new Date(momentOf(e.day, e.startTime, timeZone).getTime() - 60 * 60 * 1000) : momentOf(e.day, "09:00", timeZone);
}

/** Whether what they were asked about is over: from its start, or the end of an all-day one. */
export function isOver(r: Pick<TextRequestRow, "day" | "startTime" | "timeZone">, now = new Date()): boolean {
  return now >= (r.startTime ? momentOf(r.day, r.startTime, r.timeZone) : momentOf(addDays(r.day, 1), "00:00", r.timeZone));
}

export async function askerName(r: Pick<TextRequestRow, "askedBy" | "householdId">): Promise<string> {
  const asker = r.askedBy ? await systemDb.query.user.findFirst({ where: eq(user.id, r.askedBy) }) : undefined;
  if (asker) return firstName(asker.name);
  return (await systemDb.query.organization.findFirst({ where: eq(organization.id, r.householdId) }))?.name ?? "The family";
}

export function callOffText(r: Pick<TextRequestRow, "contactName" | "question" | "day" | "startTime">, asker: string): string {
  return (
    `Hi ${firstName(r.contactName)}, a change of plan from ${asker}: there's no need to help on ${spokenDay(r.day)}` +
    `${r.startTime ? ` at ${r.startTime}` : ""} any more. Thank you! (You were asked: "${r.question}")`
  );
}

/**
 * An event is being removed, and its requests with it. Anyone who said yes,
 * or might yet, is told, so nobody turns up for something that's off. Call it
 * before the delete, while the requests still exist.
 */
export async function helpersOfRemoved(db: Db, eventId: string): Promise<() => void> {
  const rows = await db.select().from(textRequest).where(and(eq(textRequest.eventId, eventId), inArray(textRequest.status, ["waiting", "yes"])));
  const told = rows.filter((r) => !isOver(r));
  return () =>
    afterCommit(() =>
      inBackground(
        (async () => {
          for (const r of told) {
            const contact = await systemDb.query.outsideContact.findFirst({ where: eq(outsideContact.id, r.contactId) });
            if (!contact) continue;
            await sendText({ householdId: r.householdId, phone: contact.phone, place: "notice", body: callOffText(r, await askerName(r)) });
          }
        })(),
      ),
    );
}
