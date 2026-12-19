import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { CALENDAR_SCOPE, OWN_EVENTS_SCOPE } from "../src/calendar/google";
import { calendarIdle, choreEventId, choreTimeEventId, eventId, familyEventId, setGoogleForTests } from "../src/calendar/sync";
import { db } from "../src/db";
import { eq } from "drizzle-orm";

import { account, calendarLink } from "../src/db/schema";
import { household, signUp, type TestUser } from "./helpers";

/** A stand-in for the Google Calendar API that keeps events in memory. */
const calendars = new Map<string, Map<string, Record<string, unknown>>>();
const calls: string[] = [];
let failNext = 0;
/** While set, Google's answer to listing a calendar's changes waits for this. */
let holdChanges: Promise<void> | null = null;
let version = 0;
let server: Server;

beforeAll(async () => {
  server = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const body = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    const url = decodeURIComponent(req.url ?? "");
    calls.push(`${req.method} ${url} ${req.headers.authorization}`);
    const send = (status: number, data: unknown = {}) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(data));
    };
    if (failNext > 0) {
      failNext--;
      return send(503);
    }
    let m: RegExpExecArray | null;
    const [path, search = ""] = url.split("?");
    const query = new URLSearchParams(search);
    const stamp = (e: Record<string, unknown>) => ({ ...e, updated: new Date().toISOString(), _v: ++version });
    if (req.method === "POST" && path === "/calendars") {
      const id = `cal-${calendars.size + 1}@group.calendar.google.com`;
      calendars.set(id, new Map());
      return send(200, { id, ...body });
    }
    if ((m = /^\/calendars\/([^/]+)$/.exec(path!)) && req.method === "DELETE") {
      return send(calendars.delete(m[1]!) ? 204 : 404);
    }
    if ((m = /^\/calendars\/([^/]+)\/events(?:\/([^/]+))?$/.exec(path!))) {
      if (m[1] === "primary" && !calendars.has("primary")) calendars.set("primary", new Map());
      const cal = calendars.get(m[1]!);
      if (!cal) return send(404);
      if (req.method === "GET" && !m[2]) {
        if (holdChanges && !query.has("timeMin")) await holdChanges;
        const since = query.get("syncToken");
        if (since === "gone") return send(410);
        const items = [...cal.values()].filter((e) => !since || Number(e._v) > Number(since));
        return send(200, { items, ...(query.has("timeMin") ? {} : { nextSyncToken: String(version) }) });
      }
      if (req.method === "GET") return cal.has(m[2]!) ? send(200, cal.get(m[2]!)) : send(404);
      if (req.method === "POST") {
        const id = String(body.id ?? `own${++version}`);
        cal.set(id, stamp({ ...body, id, organizer: { self: true } }));
        return send(200, cal.get(id));
      }
      if (req.method === "PUT") return cal.has(m[2]!) ? (cal.set(m[2]!, stamp({ ...body, id: m[2] })), send(200, body)) : send(404);
      if (req.method === "PATCH") return cal.has(m[2]!) ? (cal.set(m[2]!, stamp({ ...cal.get(m[2]!), ...body })), send(200, cal.get(m[2]!))) : send(404);
      if (req.method === "DELETE") {
        const had = cal.get(m[2]!);
        if (!had || had.status === "cancelled") return send(410);
        cal.set(m[2]!, stamp({ ...had, status: "cancelled" }));
        return send(204);
      }
    }
    send(400);
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  setGoogleForTests({ base: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, token: async (l) => `token-for-${l.userId}` });
});
afterAll(() => new Promise((r) => server.close(r)));
beforeEach(() => {
  calls.length = 0;
});

let alice: TestUser, bob: TestUser;
beforeAll(async () => {
  [alice, bob] = await Promise.all([signUp("alice"), signUp("bob")]);
  await household([[alice, "owner"], [bob, "adult"]]);
});

async function grantGoogle(u: TestUser, scope = `openid email ${CALENDAR_SCOPE}`) {
  await db.insert(account).values({
    id: randomUUID(), accountId: `google-${u.id}`, providerId: "google", userId: u.id, scope,
    createdAt: new Date(), updatedAt: new Date(),
  });
}

/** Not in the calendar: never added, or removed (Google keeps removed events as cancelled). */
const gone = (cal: Map<string, Record<string, unknown>>, id: string) => !cal.has(id) || cal.get(id)!.status === "cancelled";

async function json<T>(res: Promise<Response>): Promise<T> {
  return (await (await res).json()) as T;
}

const enable = (u: TestUser) =>
  u.request("/api/calendar/enable", { method: "POST", body: { timeZone: "America/Los_Angeles", today: "2027-04-05" } });

describe("Google Calendar", () => {
  let aliceCal: Map<string, Record<string, unknown>>;

  it("needs Google access with the narrow calendar scope first", async () => {
    expect((await enable(alice)).status).toBe(409);
    await grantGoogle(alice, "openid email profile");
    expect((await enable(alice)).status).toBe(409);
    await grantGoogle(alice);
  });

  it("makes a Homefarer calendar and fills it with the planned meals", async () => {
    await alice.request("/api/meal-plan", { method: "POST", body: { day: "2027-04-06", slot: "dinner", title: "Tacos" } });
    await calendarIdle();
    const res = await json<{ connected: boolean; meals: number }>(enable(alice));
    expect(res).toMatchObject({ connected: true, meals: 1 });
    expect(calls[0]).toBe(`POST /calendars Bearer token-for-${alice.id}`);
    aliceCal = [...calendars.values()].at(-1)!;
    const [event] = [...aliceCal.values()];
    expect(event).toMatchObject({
      summary: "Dinner: Tacos",
      start: { dateTime: "2027-04-06T18:30:00", timeZone: "America/Los_Angeles" },
      end: { dateTime: "2027-04-06T19:30:00", timeZone: "America/Los_Angeles" },
    });
    await expect(json(alice.request("/api/calendar"))).resolves.toMatchObject({ connected: true, timeZone: "America/Los_Angeles" });
  });

  it("follows meals as they are planned, moved and removed by anyone in the household", async () => {
    const meal = await json<{ id: string }>(bob.request("/api/meal-plan", { method: "POST", body: { day: "2027-04-07", slot: "lunch", title: "Soup" } }));
    await calendarIdle();
    expect(aliceCal.get(eventId(meal.id))).toMatchObject({ summary: "Lunch: Soup", start: { dateTime: "2027-04-07T12:30:00" } });

    await bob.request(`/api/meal-plan/${meal.id}`, { method: "PATCH", body: { day: "2027-04-08", slot: "breakfast" } });
    await calendarIdle();
    expect(aliceCal.get(eventId(meal.id))).toMatchObject({ summary: "Breakfast: Soup", start: { dateTime: "2027-04-08T08:00:00" } });

    await bob.request(`/api/meal-plan/${meal.id}`, { method: "DELETE" });
    await calendarIdle();
    expect(gone(aliceCal, eventId(meal.id))).toBe(true);
  });

  it("keeps Bob's private meals out of Alice's calendar", async () => {
    const meal = await json<{ id: string }>(
      bob.request("/api/meal-plan", { method: "POST", body: { day: "2027-04-07", title: "Secret snack", shared: false } }),
    );
    await calendarIdle();
    expect(gone(aliceCal, eventId(meal.id))).toBe(true);
  });

  it("notes a failure without holding up the meal plan, and recovers", async () => {
    failNext = 1;
    const res = await bob.request("/api/meal-plan", { method: "POST", body: { day: "2027-04-09", title: "Curry" } });
    expect(res.status).toBe(201);
    await calendarIdle();
    expect((await json<{ lastError: string | null }>(alice.request("/api/calendar"))).lastError).toMatch(/503/);
    await bob.request("/api/meal-plan", { method: "POST", body: { day: "2027-04-10", title: "Pizza" } });
    await calendarIdle();
    expect((await json<{ lastError: string | null }>(alice.request("/api/calendar"))).lastError).toBeNull();
  });

  it("puts family events in, all-day ones as dates, and follows changes", async () => {
    const party = await json<{ id: string }>(
      bob.request("/api/events", { method: "POST", body: { title: "Gran visits", day: "2027-04-09", endDay: "2027-04-11", location: "Here", notes: "Make up the spare bed" } }),
    );
    const dentist = await json<{ id: string }>(
      bob.request("/api/events", { method: "POST", body: { title: "Dentist", day: "2027-04-08", startTime: "09:15" } }),
    );
    await calendarIdle();
    expect(aliceCal.get(familyEventId(party.id))).toMatchObject({
      summary: "Gran visits", location: "Here", start: { date: "2027-04-09" }, end: { date: "2027-04-12" },
    });
    expect(String(aliceCal.get(familyEventId(party.id))!.description)).toContain("Make up the spare bed");
    expect(aliceCal.get(familyEventId(dentist.id))).toMatchObject({
      start: { dateTime: "2027-04-08T09:15:00", timeZone: "America/Los_Angeles" },
      end: { dateTime: "2027-04-08T10:15:00" },
    });

    await bob.request(`/api/events/${dentist.id}`, { method: "PATCH", body: { endTime: "09:45" } });
    await calendarIdle();
    expect(aliceCal.get(familyEventId(dentist.id))).toMatchObject({ end: { dateTime: "2027-04-08T09:45:00" } });

    await bob.request(`/api/events/${dentist.id}`, { method: "DELETE" });
    await calendarIdle();
    expect(gone(aliceCal, familyEventId(dentist.id))).toBe(true);
  });

  it("takes an event out of the calendar of someone it's no longer shared with", async () => {
    const ev = await json<{ id: string }>(bob.request("/api/events", { method: "POST", body: { title: "Book club", day: "2027-04-12" } }));
    await calendarIdle();
    expect(gone(aliceCal, familyEventId(ev.id))).toBe(false);
    await bob.request(`/api/events/${ev.id}`, { method: "PATCH", body: { visibility: "members", sharedWith: [] } });
    await calendarIdle();
    expect(gone(aliceCal, familyEventId(ev.id))).toBe(true);
  });

  it("keeps a surprise out of the calendar of the person it's for", async () => {
    const ev = await json<{ id: string }>(
      bob.request("/api/events", { method: "POST", body: { title: "Alice's surprise party", day: "2027-04-13", visibility: "members", sharedWith: [] } }),
    );
    await calendarIdle();
    expect(gone(aliceCal, familyEventId(ev.id))).toBe(true);
  });

  it("brings back changes made in Google to family events, for everyone", async () => {
    const ev = await json<{ id: string }>(
      bob.request("/api/events", { method: "POST", body: { title: "Parents' evening", day: "2027-04-14", startTime: "18:00" } }),
    );
    await calendarIdle();
    const gid = familyEventId(ev.id);
    // Alice moves it in Google Calendar and adds a note.
    await new Promise((r) => setTimeout(r, 20));
    aliceCal.set(gid, {
      ...aliceCal.get(gid)!, summary: "Parents' evening (hall B)",
      description: "Bring the forms\n\nFrom the family calendar in Homefarer.",
      start: { dateTime: "2027-04-15T02:30:00Z" }, end: { dateTime: "2027-04-15T03:15:00Z" },
      updated: new Date().toISOString(), _v: ++version,
    });
    expect(await json(alice.request("/api/calendar/pull", { method: "POST" }))).toEqual({ changed: 1 });
    await calendarIdle();
    const seen = await json<{ id: string; title: string; startTime: string; endTime: string; day: string; notes: string }[]>(
      bob.request("/api/events?from=2027-04-14&to=2027-04-14"),
    );
    // 02:30 UTC on the 15th is 19:30 on the 14th in Los Angeles.
    expect(seen.find((e) => e.id === ev.id)).toMatchObject({
      title: "Parents' evening (hall B)", day: "2027-04-14", startTime: "19:30", endTime: "20:15", notes: "Bring the forms",
    });
    // Nothing more to take in a second time.
    expect(await json(alice.request("/api/calendar/pull", { method: "POST" }))).toEqual({ changed: 0 });
  });

  it("shows the plan without waiting on Google, and takes in Google's changes after", async () => {
    const ev = await json<{ id: string }>(bob.request("/api/events", { method: "POST", body: { title: "Swimming", day: "2027-04-13" } }));
    await calendarIdle();
    const gid = familyEventId(ev.id);
    await new Promise((r) => setTimeout(r, 20));
    aliceCal.set(gid, { ...aliceCal.get(gid)!, summary: "Swimming (early)", updated: new Date().toISOString(), _v: ++version });
    await db.update(calendarLink).set({ lastPulledAt: null }).where(eq(calendarLink.userId, alice.id));
    let release!: () => void;
    holdChanges = new Promise((r) => (release = r));
    calls.length = 0;
    try {
      // Google hasn't answered, and the plan still comes back, to several devices at once.
      const seen = await Promise.all(
        [1, 2, 3].map(() => json<{ id: string; title: string }[]>(alice.request("/api/events?from=2027-04-13&to=2027-04-13"))),
      );
      for (const events of seen) expect(events.find((e) => e.id === ev.id)?.title).toBe("Swimming");
    } finally {
      release();
      holdChanges = null;
    }
    await calendarIdle();
    // Asked Google once for all three.
    expect(calls.filter((c) => c.startsWith("GET ") && /\/events[? ]/.test(c) && !c.includes("timeMin"))).toHaveLength(1);
    const after = await json<{ id: string; title: string }[]>(bob.request("/api/events?from=2027-04-13&to=2027-04-13"));
    expect(after.find((e) => e.id === ev.id)?.title).toBe("Swimming (early)");
  });

  it("ignores Google's copy when Homefarer's is newer, and changes to meals", async () => {
    const ev = await json<{ id: string }>(bob.request("/api/events", { method: "POST", body: { title: "Recital", day: "2027-04-16" } }));
    await calendarIdle();
    const gid = familyEventId(ev.id);
    aliceCal.set(gid, { ...aliceCal.get(gid)!, summary: "Old title", updated: "2000-01-01T00:00:00Z", _v: ++version });
    const meal = await json<{ id: string }>(bob.request("/api/meal-plan", { method: "POST", body: { day: "2027-04-16", title: "Fish" } }));
    await calendarIdle();
    aliceCal.set(eventId(meal.id), { ...aliceCal.get(eventId(meal.id))!, summary: "Dinner: Chips", updated: new Date().toISOString(), _v: ++version });
    expect(await json(alice.request("/api/calendar/pull", { method: "POST" }))).toEqual({ changed: 0 });
  });

  it("shows and changes events in Alice's own calendar only once she allows it", async () => {
    expect((await alice.request("/api/calendar/own/events?from=2027-04-12&to=2027-04-18")).status).toBe(409);
    expect((await alice.request("/api/calendar/own/enable", { method: "POST" })).status).toBe(409);
    await db.update(account).set({ scope: `openid email ${CALENDAR_SCOPE} ${OWN_EVENTS_SCOPE}` }).where(eq(account.userId, alice.id));
    expect(await json(alice.request("/api/calendar/own/enable", { method: "POST" }))).toEqual({ ownCalendars: true });
    await expect(json(alice.request("/api/calendar"))).resolves.toMatchObject({ ownCalendars: true });

    calendars.set("primary", new Map([
      ["work1", { id: "work1", summary: "Standup", start: { dateTime: "2027-04-13T16:00:00Z" }, end: { dateTime: "2027-04-13T16:15:00Z" }, organizer: { self: true } }],
      ["trip", { id: "trip", summary: "Conference", start: { date: "2027-04-14" }, end: { date: "2027-04-16" }, organizer: { self: true } }],
      ["invite", { id: "invite", summary: "Team lunch", start: { dateTime: "2027-04-15T19:00:00Z" }, end: { dateTime: "2027-04-15T20:00:00Z" }, organizer: { self: false } }],
    ]));
    const own = await json<{ id: string; title: string; day: string; endDay: string | null; startTime: string | null; endTime: string | null; canEdit: boolean }[]>(
      alice.request("/api/calendar/own/events?from=2027-04-12&to=2027-04-18"),
    );
    expect(own).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "work1", title: "Standup", day: "2027-04-13", startTime: "09:00", endTime: "09:15", canEdit: true }),
      expect.objectContaining({ id: "trip", day: "2027-04-14", endDay: "2027-04-15", startTime: null }),
      expect.objectContaining({ id: "invite", canEdit: false }),
    ]));
    // Bob never sees Alice's own calendar.
    expect((await bob.request("/api/calendar/own/events?from=2027-04-12&to=2027-04-18")).status).toBe(409);

    const made = await json<{ id: string }>(
      alice.request("/api/calendar/own/events", { method: "POST", body: { title: "Haircut", day: "2027-04-17", startTime: "11:00" } }),
    );
    expect(calendars.get("primary")!.get(made.id)).toMatchObject({
      summary: "Haircut", start: { dateTime: "2027-04-17T11:00:00", timeZone: "America/Los_Angeles" }, end: { dateTime: "2027-04-17T12:00:00" },
    });
    await alice.request(`/api/calendar/own/events/${made.id}`, { method: "PUT", body: { title: "Haircut", day: "2027-04-17", startTime: "10:30", endTime: "11:00" } });
    expect(calendars.get("primary")!.get(made.id)).toMatchObject({ start: { dateTime: "2027-04-17T10:30:00" } });
    expect((await alice.request(`/api/calendar/own/events/${made.id}`, { method: "DELETE" })).status).toBe(204);
    expect(gone(calendars.get("primary")!, made.id)).toBe(true);

    await alice.request("/api/calendar/own/disable", { method: "POST" });
    expect((await alice.request("/api/calendar/own/events?from=2027-04-12&to=2027-04-18")).status).toBe(409);
  });

  it("puts a chore in the calendar of the person doing it, as one repeating event", async () => {
    // 2027-04-05 is a Monday; the chore starts on a Wednesday but falls on Tuesdays and Fridays.
    const bins = await json<{ id: string }>(
      bob.request("/api/chores", {
        method: "POST",
        body: { title: "Bins out", startDay: "2027-04-07", time: "19:00", repeat: { every: 1, unit: "week", weekDays: [2, 5] }, assigneeIds: [alice.id] },
      }),
    );
    const gutters = await json<{ id: string }>(
      bob.request("/api/chores", { method: "POST", body: { title: "Gutters", startDay: "2027-04-30", repeat: { every: 6, unit: "month" }, assigneeIds: [bob.id] } }),
    );
    await calendarIdle();
    expect(aliceCal.get(choreEventId(bins.id))).toMatchObject({
      summary: "Bins out",
      recurrence: ["RRULE:FREQ=WEEKLY;BYDAY=TU,FR;WKST=MO"],
      // The first real time, not the start day.
      start: { dateTime: "2027-04-09T19:00:00", timeZone: "America/Los_Angeles" },
      end: { dateTime: "2027-04-09T19:30:00" },
    });
    expect(String(aliceCal.get(choreEventId(bins.id))!.description)).toContain("Every week on Tue, Fri.");
    // Bob's chore isn't Alice's.
    expect(gone(aliceCal, choreEventId(gutters.id))).toBe(true);

    // Handed to Bob, it leaves Alice's calendar; Bob's comes to her.
    await bob.request(`/api/chores/${bins.id}`, { method: "PATCH", body: { assigneeIds: [bob.id] } });
    await bob.request(`/api/chores/${gutters.id}`, { method: "PATCH", body: { assigneeIds: [alice.id] } });
    await calendarIdle();
    expect(gone(aliceCal, choreEventId(bins.id))).toBe(true);
    expect(aliceCal.get(choreEventId(gutters.id))).toMatchObject({
      summary: "Gutters",
      start: { date: "2027-04-30" },
      end: { date: "2027-05-01" },
      recurrence: ["RRULE:FREQ=MONTHLY;INTERVAL=6;BYMONTHDAY=28,29,30;BYSETPOS=-1"],
    });

    // Changes as it changes; removed with it.
    await bob.request(`/api/chores/${gutters.id}`, { method: "PATCH", body: { title: "Clear the gutters", repeat: null } });
    await calendarIdle();
    expect(aliceCal.get(choreEventId(gutters.id))).toMatchObject({ summary: "Clear the gutters" });
    expect(aliceCal.get(choreEventId(gutters.id))!.recurrence).toBeUndefined();
    await bob.request(`/api/chores/${gutters.id}`, { method: "DELETE" });
    await calendarIdle();
    expect(gone(aliceCal, choreEventId(gutters.id))).toBe(true);
  });

  it("leaves a time someone else does out of the usual person's event, and puts it in theirs", async () => {
    // Every Monday at 08:00, usually Alice; 2027-04-12 is a Monday.
    const plants = await json<{ id: string }>(
      bob.request("/api/chores", {
        method: "POST",
        body: { title: "Water plants", startDay: "2027-04-05", time: "08:00", repeat: { every: 1, unit: "week", weekDays: [1] }, assigneeIds: [alice.id] },
      }),
    );
    await bob.request(`/api/chores/${plants.id}/days/2027-04-12/assignee`, { method: "PUT", body: { assigneeIds: [bob.id] } });
    await calendarIdle();
    expect(aliceCal.get(choreEventId(plants.id))!.recurrence).toEqual([
      "RRULE:FREQ=WEEKLY;BYDAY=MO;WKST=MO",
      "EXDATE;TZID=America/Los_Angeles:20270412T080000",
    ]);

    // A Monday Bob usually does, handed to Alice: just that day in her calendar.
    const bikes = await json<{ id: string }>(
      bob.request("/api/chores", {
        method: "POST",
        body: { title: "Oil the bikes", startDay: "2027-04-05", repeat: { every: 1, unit: "week", weekDays: [1] }, assigneeIds: [bob.id] },
      }),
    );
    await bob.request(`/api/chores/${bikes.id}/days/2027-04-19/assignee`, { method: "PUT", body: { assigneeIds: [alice.id] } });
    await calendarIdle();
    expect(gone(aliceCal, choreEventId(bikes.id))).toBe(true);
    expect(aliceCal.get(choreTimeEventId(bikes.id, "2027-04-19"))).toMatchObject({ summary: "Oil the bikes", start: { date: "2027-04-19" } });
    expect(aliceCal.get(choreTimeEventId(bikes.id, "2027-04-19"))!.recurrence).toBeUndefined();

    // Both back to normal.
    await bob.request(`/api/chores/${bikes.id}/days/2027-04-19/assignee`, { method: "DELETE" });
    await bob.request(`/api/chores/${plants.id}/days/2027-04-12/assignee`, { method: "DELETE" });
    await calendarIdle();
    expect(gone(aliceCal, choreTimeEventId(bikes.id, "2027-04-19"))).toBe(true);
    expect(aliceCal.get(choreEventId(plants.id))!.recurrence).toEqual(["RRULE:FREQ=WEEKLY;BYDAY=MO;WKST=MO"]);
  });

  it("puts a shared chore in each person's calendar, and takes it out when they come off it", async () => {
    // Every Monday, Alice and Bob together; 2027-04-12 is a Monday.
    const tidy = await json<{ id: string }>(
      bob.request("/api/chores", {
        method: "POST",
        body: { title: "Tidy the shed", startDay: "2027-04-05", repeat: { every: 1, unit: "week", weekDays: [1] }, assigneeIds: [bob.id, alice.id] },
      }),
    );
    await calendarIdle();
    expect(aliceCal.get(choreEventId(tidy.id))).toMatchObject({ summary: "Tidy the shed", recurrence: ["RRULE:FREQ=WEEKLY;BYDAY=MO;WKST=MO"] });

    // One Monday is Bob's alone: it's left out of Alice's event.
    await bob.request(`/api/chores/${tidy.id}/days/2027-04-12/assignee`, { method: "PUT", body: { assigneeIds: [bob.id] } });
    await calendarIdle();
    expect((aliceCal.get(choreEventId(tidy.id))!.recurrence as string[]).some((r) => r.startsWith("EXDATE") && r.includes("20270412"))).toBe(true);

    // Off the chore altogether, it leaves her calendar.
    await bob.request(`/api/chores/${tidy.id}`, { method: "PATCH", body: { assigneeIds: [bob.id] } });
    await calendarIdle();
    expect(gone(aliceCal, choreEventId(tidy.id))).toBe(true);
  });

  it("adds the chores someone already does when they connect", async () => {
    const carol = await signUp("carol");
    const home = await household([[carol, "owner"]]);
    const walk = await json<{ id: string }>(
      carol.request("/api/chores", { method: "POST", body: { title: "Walk the dog", startDay: "2027-04-05", repeat: { every: 1, unit: "day" }, assigneeIds: [carol.id] } }),
    );
    expect(home).toBeTruthy();
    await grantGoogle(carol);
    const res = await json<{ chores: number }>(enable(carol));
    expect(res.chores).toBe(1);
    const carolCal = [...calendars.values()].at(-1)!;
    expect(carolCal.get(choreEventId(walk.id))).toMatchObject({ summary: "Walk the dog", recurrence: ["RRULE:FREQ=DAILY"] });
  });

  it("removes the calendar when turned off", async () => {
    const count = calendars.size;
    expect(await json(alice.request("/api/calendar/disable", { method: "POST" }))).toMatchObject({ calendarRemoved: true });
    expect(calendars.size).toBe(count - 1);
    await bob.request("/api/meal-plan", { method: "POST", body: { day: "2027-04-11", title: "Stew" } });
    await calendarIdle();
    expect(calls.filter((c) => c.includes(alice.id) && c.startsWith("PUT"))).toHaveLength(0);
  });
});
