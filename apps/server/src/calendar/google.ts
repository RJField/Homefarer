/**
 * The few Google Calendar API calls the app makes. With the
 * calendar.app.created scope Google only lets it see and change calendars
 * it created itself, never the person's own calendars.
 */
export const CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar.app.created";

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

export interface CalendarEvent {
  /** "confirmed", so that a meal removed and planned again shows again. */
  status: "confirmed";
  summary: string;
  description: string;
  location?: string;
  start: EventTime;
  end: EventTime;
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
      const res = await ok(await call("POST", "/calendars", { summary, timeZone, description: "Meals and family events from Homefarer." }), "create the calendar");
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
    async deleteEvent(calendarId: string, eventId: string): Promise<void> {
      const res = await call("DELETE", `/calendars/${encodeURIComponent(calendarId)}/events/${eventId}`);
      if (res.status !== 404 && res.status !== 410) await ok(res, "remove an event");
    },
  };
}
