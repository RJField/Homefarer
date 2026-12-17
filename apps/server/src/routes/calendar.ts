import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";

import type { AppEnv } from "../app";
import { CALENDAR_SCOPE, GoogleError } from "../calendar/google";
import { backfill, clientFor, SLOT_TIMES } from "../calendar/sync";
import { account, calendarLink } from "../db/schema";
import { env } from "../env";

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
      .select()
      .from(account)
      .where(and(eq(account.userId, viewer.userId), eq(account.providerId, "google")));
    const granted = accounts.find((a) => (a.scope ?? "").split(/[\s,]+/).includes(CALENDAR_SCOPE));
    if (!granted) return c.json({ error: "Give Homefarer access to Google Calendar first", needsGoogle: true }, 409);

    const draft = {
      userId: viewer.userId, accountId: granted.id, googleCalendarId: "", timeZone: input.data.timeZone,
      lastError: null, createdAt: new Date(), updatedAt: new Date(),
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
  });
