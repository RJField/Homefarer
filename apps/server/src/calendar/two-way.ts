import { eventTimesProblem } from "@homefarer/shared";
import { and, eq, isNull, lt, or } from "drizzle-orm";

import { loadAccess, loadViewer, viewersOf } from "../access";
import type { Db } from "../db";
import { calendarLink, householdEvent } from "../db/schema";
import { notify } from "../live";
import type { CalendarEvent, GoogleEvent } from "./google";
import { clientFor, FAMILY_FOOTER, familyEventChanged } from "./sync";

type Link = typeof calendarLink.$inferSelect;
type FamilyEvent = typeof householdEvent.$inferSelect;

/** An event's times and text the way Homefarer keeps them: wall-clock days and times. */
export interface EventFields {
  title: string;
  day: string;
  endDay: string | null;
  startTime: string | null;
  endTime: string | null;
  location: string | null;
  notes: string | null;
}

function addDay(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** The day and "HH:MM" an instant falls on in a time zone. */
export function wallClock(instant: string, timeZone: string): { day: string; time: string } {
  // A time without an offset is already wall-clock time in the event's zone.
  if (!/(Z|[+-]\d{2}:\d{2})$/i.test(instant)) return { day: instant.slice(0, 10), time: instant.slice(11, 16) };
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    })
      .formatToParts(new Date(instant))
      .map((p) => [p.type, p.value]),
  );
  return { day: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

/** Reads a Google event into Homefarer's shape, in the person's time zone. Null if it has no usable times. */
export function fromGoogle(e: GoogleEvent, timeZone: string, footer: string | null = null): EventFields | null {
  let notes = e.description?.trim() ?? "";
  if (footer && notes.endsWith(footer)) notes = notes.slice(0, -footer.length).trim();
  const base = { title: e.summary?.trim() || "(No title)", location: e.location?.trim() || null, notes: notes || null };
  if (e.start?.date) {
    // Google's all-day end is the day after the last day.
    const last = e.end?.date ? addDay(e.end.date, -1) : e.start.date;
    return { ...base, day: e.start.date, endDay: last > e.start.date ? last : null, startTime: null, endTime: null };
  }
  if (!e.start?.dateTime) return null;
  const start = wallClock(e.start.dateTime, timeZone);
  const end = e.end?.dateTime ? wallClock(e.end.dateTime, timeZone) : null;
  // Homefarer keeps timed events within one day; one that runs past midnight ends at 23:59 here.
  const endTime = !end ? null : end.day === start.day ? end.time : "23:59";
  return { ...base, day: start.day, endDay: null, startTime: start.time, endTime: endTime && endTime > start.time ? endTime : null };
}

/** Homefarer's shape as a Google event, for the person's own calendar. */
export function toGoogle(f: EventFields, timeZone: string): Omit<CalendarEvent, "status"> {
  const base = { summary: f.title, description: f.notes ?? "", ...(f.location ? { location: f.location } : { location: "" }) };
  if (!f.startTime) return { ...base, start: { date: f.day }, end: { date: addDay(f.endDay ?? f.day, 1) } };
  const [h, m] = f.startTime.split(":").map(Number);
  const endMinutes = f.endTime ? undefined : Math.min(h! * 60 + m! + 60, 23 * 60 + 59);
  const pad = (n: number) => String(n).padStart(2, "0");
  const endTime = f.endTime ?? `${pad(Math.floor(endMinutes! / 60))}:${pad(endMinutes! % 60)}`;
  return {
    ...base,
    start: { dateTime: `${f.day}T${f.startTime}:00`, timeZone },
    end: { dateTime: `${f.day}T${endTime}:00`, timeZone },
  };
}

const FAMILY_ID = /^hfe([0-9a-f]{8})([0-9a-f]{4})([0-9a-f]{4})([0-9a-f]{4})([0-9a-f]{12})$/;

function same(ev: FamilyEvent, f: EventFields): boolean {
  return (
    ev.title === f.title && ev.day === f.day && (ev.endDay ?? null) === f.endDay && ev.startTime === f.startTime &&
    ev.endTime === f.endTime && (ev.location ?? null) === f.location && (ev.notes ?? null) === f.notes
  );
}

/** Don't ask Google again for this person more often than this. */
const PULL_EVERY_MS = 30_000;

/**
 * Brings back changes the person made in Google to family events in their
 * Homefarer calendar: a new time, title, place or notes. Only events they may
 * edit, and only when Google's copy is newer than Homefarer's. Removing an
 * event in Google doesn't remove it for the family; it comes back with the
 * next change. Meals and anything else in that calendar are left alone.
 * Returns how many events changed.
 *
 * It waits on Google, so never call it inside a request's transaction: that
 * would hold one of the server's few database connections for the whole wait,
 * and the Google sign-in token is read on a second one. Give it `systemDb`,
 * where each query takes a connection only for as long as it runs.
 */
export async function pullFamilyChanges(db: Db, link: Link, opts: { force?: boolean } = {}): Promise<number> {
  if (!opts.force && link.lastPulledAt && Date.now() - link.lastPulledAt.getTime() < PULL_EVERY_MS) return 0;
  // Claim this pull in one step, so that several devices opening the plan at once ask Google only once.
  const due = opts.force
    ? eq(calendarLink.userId, link.userId)
    : and(
        eq(calendarLink.userId, link.userId),
        or(isNull(calendarLink.lastPulledAt), lt(calendarLink.lastPulledAt, new Date(Date.now() - PULL_EVERY_MS))),
      );
  const claimed = await db.update(calendarLink).set({ lastPulledAt: new Date() }).where(due).returning({ userId: calendarLink.userId });
  if (claimed.length === 0) return 0;

  const google = clientFor(link);
  let page = await google.listEvents(link.googleCalendarId, { syncToken: link.syncToken });
  if (page.expired) page = await google.listEvents(link.googleCalendarId, { syncToken: null });

  const viewer = await loadViewer(db, link.userId);
  let changed = 0;
  for (const item of page.items) {
    const m = FAMILY_ID.exec(item.id);
    if (!m || item.status === "cancelled") continue;
    const id = m.slice(1).join("-");
    const ev = await db.query.householdEvent.findFirst({ where: eq(householdEvent.id, id) });
    if (!ev || !(await loadAccess(db, viewer, "event", ev)).edit) continue;
    if (!item.updated || new Date(item.updated) <= ev.updatedAt) continue;
    const fields = fromGoogle(item, link.timeZone, FAMILY_FOOTER);
    if (!fields || same(ev, fields) || eventTimesProblem(fields)) continue;

    const [row] = await db.update(householdEvent).set(fields).where(eq(householdEvent.id, ev.id)).returning();
    const before = await viewersOf(db, "event", ev);
    notify(before, { type: "events" });
    familyEventChanged(row!, { before: ev, viewers: before });
    changed++;
  }
  if (page.nextSyncToken) await db.update(calendarLink).set({ syncToken: page.nextSyncToken }).where(eq(calendarLink.userId, link.userId));
  return changed;
}
