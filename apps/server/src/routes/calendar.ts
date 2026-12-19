import { eventRangeSchema, ownEventSchema } from "@homefarer/shared";
import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";

import type { AppEnv } from "../app";
import { CALENDAR_SCOPE, GoogleError, OWN_EVENTS_SCOPE, type GoogleEvent } from "../calendar/google";
import { fromGoogle, pullFamilyChanges, toGoogle } from "../calendar/two-way";
import { backfill, clientFor, SLOT_TIMES } from "../calendar/sync";
import { asUser, systemDb } from "../db/request";
import { account, calendarLink } from "../db/schema";
import { env } from "../env";

type Link = typeof calendarLink.$inferSelect;

function addDay(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

async function grantedScopes(db: AppEnv["Variables"]["db"], link: Link): Promise<string[]> {
  // Only the scope column: the app's database role can't read tokens.
  const [row] = await db.select({ scope: account.scope }).from(account).where(eq(account.id, link.accountId));
  return (row?.scope ?? "").split(/[\s,]+/).filter(Boolean);
}

/** What the app gets for an event in the person's own calendar. Sent to them only, never stored. */
function presentOwn(e: GoogleEvent, timeZone: string) {
  const fields = fromGoogle(e, timeZone);
  if (!fields || e.status === "cancelled") return null;
  return {
    id: e.id,
    ...fields,
    // Only events they organise; for others Google keeps the organiser's copy.
    canEdit: e.organizer?.self !== false,
    recurring: Boolean(e.recurringEventId),
    link: e.htmlLink ?? null,
  };
}

const NOT_ON = { error: "Your own calendars aren't turned on" };

/** The person's calendar link, if they turned on their own calendars. */
async function ownLink({ viewer }: AppEnv["Variables"]): Promise<Link | null> {
  const link = await linkOf(viewer.userId);
  return link?.ownCalendars ? link : null;
}

/**
 * The person's calendar link, read in a short transaction of its own. The
 * routes that wait on Google run outside the request's transaction (see
 * OUTSIDE_TRANSACTION in app.ts), so the wait holds no database connection.
 */
async function linkOf(userId: string): Promise<Link | undefined> {
  return asUser(userId, (tx) => tx.query.calendarLink.findFirst({ where: eq(calendarLink.userId, userId) }));
}

function googleFailure(e: unknown) {
  const status = e instanceof GoogleError ? e.status : 0;
  return status === 401 || status === 403
    ? { error: "Google didn't allow it. Turn on your own calendars again.", status: 502 as const }
    : { error: "Couldn't reach Google Calendar", status: 502 as const };
}

const enableSchema = z.object({
  timeZone: z.string().refine((tz) => {
    try {
      new Intl.DateTimeFormat("en", { timeZone: tz });
      return true;
    } catch {
      return false;
    }
  }, "Unknown time zone"),
  today: z.iso.date(),
});

export const calendar = new Hono<AppEnv>()
  /** Whether Google Calendar can be used here, and whether this person has it on. */
  .get("/", async (c) => {
    const { db, viewer } = c.var;
    const link = await db.query.calendarLink.findFirst({ where: eq(calendarLink.userId, viewer.userId) });
    return c.json({
      available: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
      scope: CALENDAR_SCOPE,
      connected: Boolean(link),
      ownScope: OWN_EVENTS_SCOPE,
      ownCalendars: Boolean(link?.ownCalendars),
      timeZone: link?.timeZone ?? null,
      lastError: link?.lastError ?? null,
      slotTimes: SLOT_TIMES,
    });
  })

  /**
   * Turns the meal calendar on, once the person has given access through
   * Google (the app asks for that with Better Auth's link-social). Makes the
   * "Homefarer" calendar and fills it with the planned meals and family events.
   */
  .post("/enable", async (c) => {
    const { db, viewer } = c.var;
    const input = enableSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!input.success) return c.json({ error: "Send your time zone and today's date" }, 400);
    const existing = await db.query.calendarLink.findFirst({ where: eq(calendarLink.userId, viewer.userId) });
    if (existing) return c.json({ connected: true });

    const accounts = await db
      .select({ id: account.id, scope: account.scope })
      .from(account)
      .where(and(eq(account.userId, viewer.userId), eq(account.providerId, "google")));
    const granted = accounts.find((a) => (a.scope ?? "").split(/[\s,]+/).includes(CALENDAR_SCOPE));
    if (!granted) return c.json({ error: "Give Homefarer access to Google Calendar first", needsGoogle: true }, 409);

    const draft = {
      userId: viewer.userId, accountId: granted.id, googleCalendarId: "", timeZone: input.data.timeZone,
      lastError: null, ownCalendars: false, syncToken: null, lastPulledAt: null, createdAt: new Date(), updatedAt: new Date(),
    };
    try {
      draft.googleCalendarId = await clientFor(draft).createCalendar("Homefarer", input.data.timeZone);
    } catch (e) {
      const status = e instanceof GoogleError ? e.status : 0;
      return c.json({ error: status === 401 || status === 403 ? "Google didn't allow it. Try connecting again." : "Couldn't reach Google Calendar" }, 502);
    }
    const [link] = await db.insert(calendarLink).values(draft).onConflictDoNothing().returning();
    if (!link) return c.json({ connected: true });
    const added = await backfill(db, link, input.data.today);
    return c.json({ connected: true, ...added });
  })

  /** Stops the calendar and removes it from the person's Google account. */
  .post("/disable", async (c) => {
    const { db, viewer } = c.var;
    const link = await db.query.calendarLink.findFirst({ where: eq(calendarLink.userId, viewer.userId) });
    if (!link) return c.json({ connected: false });
    await db.delete(calendarLink).where(eq(calendarLink.userId, viewer.userId));
    let removed = true;
    try {
      await clientFor(link).deleteCalendar(link.googleCalendarId);
    } catch {
      removed = false; // Access may already be gone; the person can delete it in Google.
    }
    return c.json({ connected: false, calendarRemoved: removed });
  })

  /**
   * Turns on seeing and changing the person's own Google calendars here, once
   * they gave the extra access through Google. Needs the Homefarer calendar on.
   */
  .post("/own/enable", async (c) => {
    const { db, viewer } = c.var;
    const link = await db.query.calendarLink.findFirst({ where: eq(calendarLink.userId, viewer.userId) });
    if (!link) return c.json({ error: "Turn on Google Calendar first" }, 409);
    if (!(await grantedScopes(db, link)).includes(OWN_EVENTS_SCOPE)) {
      return c.json({ error: "Give Homefarer access to your own calendars first", needsGoogle: true }, 409);
    }
    await db.update(calendarLink).set({ ownCalendars: true }).where(eq(calendarLink.userId, viewer.userId));
    return c.json({ ownCalendars: true });
  })

  /** Stops using the person's own calendars. Google keeps the grant until they remove it there. */
  .post("/own/disable", async (c) => {
    const { db, viewer } = c.var;
    await db.update(calendarLink).set({ ownCalendars: false }).where(eq(calendarLink.userId, viewer.userId));
    return c.json({ ownCalendars: false });
  })

  /** Brings back changes made in Google to family events now, rather than on the next look at the plan. */
  .post("/pull", async (c) => {
    const link = await linkOf(c.var.viewer.userId);
    if (!link) return c.json({ changed: 0 });
    try {
      return c.json({ changed: await pullFamilyChanges(systemDb, link, { force: true }) });
    } catch (e) {
      const f = googleFailure(e);
      return c.json({ error: f.error }, f.status);
    }
  })

  /** Events in the person's main Google calendar from `from` to `to`, read live from Google. */
  .get("/own/events", async (c) => {
    const link = await ownLink(c.var);
    if (!link) return c.json(NOT_ON, 409);
    const range = eventRangeSchema.safeParse({ from: c.req.query("from"), to: c.req.query("to") });
    if (!range.success) return c.json({ error: "Give from and to as dates, at most 62 days apart" }, 400);
    try {
      // A day either side covers every time zone; the exact days are picked below.
      const { items } = await clientFor(link).listEvents("primary", {
        timeMin: `${addDay(range.data.from, -1)}T00:00:00Z`,
        timeMax: `${addDay(range.data.to, 2)}T00:00:00Z`,
      });
      const events = items
        .map((e) => presentOwn(e, link.timeZone))
        .filter((e): e is NonNullable<typeof e> => e !== null && e.day <= range.data.to && (e.endDay ?? e.day) >= range.data.from);
      return c.json(events);
    } catch (e) {
      const f = googleFailure(e);
      return c.json({ error: f.error }, f.status);
    }
  })

  .post("/own/events", async (c) => {
    const link = await ownLink(c.var);
    if (!link) return c.json(NOT_ON, 409);
    const input = ownEventSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!input.success) return c.json({ error: z.treeifyError(input.error) }, 400);
    try {
      const created = presentOwn(await clientFor(link).insertEvent("primary", toGoogle(input.data, link.timeZone)), link.timeZone);
      // Google answered with an event we can't show (such as a cancelled one): say so rather than send nothing.
      return created ? c.json(created, 201) : c.json({ error: "Google didn't send the event back" }, 502);
    } catch (e) {
      const f = googleFailure(e);
      return c.json({ error: f.error }, f.status);
    }
  })

  /** Replaces the event's title, times, place and notes. */
  .put("/own/events/:id", async (c) => {
    const link = await ownLink(c.var);
    if (!link) return c.json(NOT_ON, 409);
    const input = ownEventSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!input.success) return c.json({ error: z.treeifyError(input.error) }, 400);
    try {
      const updated = await clientFor(link).patchEvent("primary", c.req.param("id"), toGoogle(input.data, link.timeZone));
      const shown = presentOwn(updated, link.timeZone);
      return shown ? c.json(shown) : c.json({ error: "Not found" }, 404);
    } catch (e) {
      if (e instanceof GoogleError && e.status === 404) return c.json({ error: "Not found" }, 404);
      const f = googleFailure(e);
      return c.json({ error: f.error }, f.status);
    }
  })

  .get("/own/events/:id", async (c) => {
    const link = await ownLink(c.var);
    if (!link) return c.json(NOT_ON, 409);
    try {
      const e = await clientFor(link).getEvent("primary", c.req.param("id"));
      const shown = e && presentOwn(e, link.timeZone);
      return shown ? c.json(shown) : c.json({ error: "Not found" }, 404);
    } catch (e) {
      const f = googleFailure(e);
      return c.json({ error: f.error }, f.status);
    }
  })

  .delete("/own/events/:id", async (c) => {
    const link = await ownLink(c.var);
    if (!link) return c.json(NOT_ON, 409);
    try {
      await clientFor(link).deleteEvent("primary", c.req.param("id"));
      return c.body(null, 204);
    } catch (e) {
      const f = googleFailure(e);
      return c.json({ error: f.error }, f.status);
    }
  });
