/**
 * The few Google Calendar API calls the app makes. With the
 * calendar.app.created scope Google only lets it see and change calendars
 * it created itself, never the person's own calendars.
 */
export const CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar.app.created";
/**
 * Optional, asked for separately: see and change events on calendars the
 * person owns (not ones only shared with them). Never stored on the server.
 */
export const OWN_EVENTS_SCOPE = "https://www.googleapis.com/auth/calendar.events.owned";

export class GoogleError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** A timed slot, or a whole day (`date`, with an end the day after the last one). */
export type EventTime = { dateTime: string; timeZone: string } | { date: string };

/** An event as Google returns it, with the fields Homefarer reads. */
export interface GoogleEvent {
  id: string;
  status?: "confirmed" | "tentative" | "cancelled";
  summary?: string;
  description?: string;
  location?: string;
  start?: { date?: string; dateTime?: string; timeZone?: string };
  end?: { date?: string; dateTime?: string; timeZone?: string };
  updated?: string;
  recurringEventId?: string;
  organizer?: { self?: boolean };
  htmlLink?: string;
}

export interface CalendarEvent {
  /** "confirmed", so that a meal removed and planned again shows again. */
  status: "confirmed";
  summary: string;
  description: string;
  location?: string;
  start: EventTime;
  end: EventTime;
  /** iCalendar rules for a repeating event, such as "RRULE:FREQ=WEEKLY;BYDAY=TU". */
  recurrence?: string[];
}

export function googleCalendar(base: string, token: () => Promise<string>) {
  async function call(method: string, path: string, body?: unknown): Promise<Response> {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: { Authorization: `Bearer ${await token()}`, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(20_000),
    });
    return res;
  }
  async function ok(res: Response, what: string): Promise<Response> {
    if (!res.ok) throw new GoogleError(res.status, `Google Calendar refused to ${what} (${res.status})`);
    return res;
  }

  return {
    async createCalendar(summary: string, timeZone: string): Promise<string> {
      const res = await ok(await call("POST", "/calendars", { summary, timeZone, description: "Meals, family events and chores from Homefarer." }), "create the calendar");
      return ((await res.json()) as { id: string }).id;
    },
    async deleteCalendar(calendarId: string): Promise<void> {
      const res = await call("DELETE", `/calendars/${encodeURIComponent(calendarId)}`);
      if (res.status !== 404 && res.status !== 410) await ok(res, "remove the calendar");
    },
    /** Creates or replaces the event with this id. */
    async putEvent(calendarId: string, eventId: string, event: CalendarEvent): Promise<void> {
      const path = `/calendars/${encodeURIComponent(calendarId)}/events`;
      const updated = await call("PUT", `${path}/${eventId}`, event);
      if (updated.ok) return;
      if (updated.status !== 404) await ok(updated, "update an event");
      await ok(await call("POST", path, { ...event, id: eventId }), "add an event");
    },
    /**
     * Events in a time window (recurring ones as single instances), or what
     * changed since `syncToken`. A gone token (410) comes back as `expired`.
     */
    async listEvents(
      calendarId: string,
      query: { timeMin: string; timeMax: string } | { syncToken: string | null },
    ): Promise<{ items: GoogleEvent[]; nextSyncToken: string | null; expired?: true }> {
      const items: GoogleEvent[] = [];
      let pageToken: string | undefined;
      for (let page = 0; page < 20; page++) {
        const params = new URLSearchParams({ maxResults: "250" });
        if ("timeMin" in query) {
          params.set("timeMin", query.timeMin);
          params.set("timeMax", query.timeMax);
          params.set("singleEvents", "true");
          params.set("orderBy", "startTime");
        } else {
          params.set("showDeleted", "true");
          if (query.syncToken) params.set("syncToken", query.syncToken);
        }
        if (pageToken) params.set("pageToken", pageToken);
        const res = await call("GET", `/calendars/${encodeURIComponent(calendarId)}/events?${params}`);
        if (res.status === 410) return { items: [], nextSyncToken: null, expired: true };
        await ok(res, "read events");
        const body = (await res.json()) as { items?: GoogleEvent[]; nextPageToken?: string; nextSyncToken?: string };
        items.push(...(body.items ?? []));
        if (!body.nextPageToken) return { items, nextSyncToken: body.nextSyncToken ?? null };
        pageToken = body.nextPageToken;
      }
      return { items, nextSyncToken: null };
    },
    async getEvent(calendarId: string, eventId: string): Promise<GoogleEvent | null> {
      const res = await call("GET", `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`);
      if (res.status === 404 || res.status === 410) return null;
      return (await (await ok(res, "read an event")).json()) as GoogleEvent;
    },
    async insertEvent(calendarId: string, event: Omit<CalendarEvent, "status">): Promise<GoogleEvent> {
      const res = await ok(await call("POST", `/calendars/${encodeURIComponent(calendarId)}/events`, event), "add an event");
      return (await res.json()) as GoogleEvent;
    },
    /** Changes only the fields given. */
    async patchEvent(calendarId: string, eventId: string, fields: Partial<CalendarEvent>): Promise<GoogleEvent> {
      const res = await ok(
        await call("PATCH", `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`, fields),
        "change an event",
      );
      return (await res.json()) as GoogleEvent;
    },
    async deleteEvent(calendarId: string, eventId: string): Promise<void> {
      const res = await call("DELETE", `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`);
      if (res.status !== 404 && res.status !== 410) await ok(res, "remove an event");
    },
  };
}
