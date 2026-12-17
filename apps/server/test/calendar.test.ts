import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { CALENDAR_SCOPE } from "../src/calendar/google";
import { calendarIdle, eventId, familyEventId, setGoogleForTests } from "../src/calendar/sync";
import { db } from "../src/db";
import { account } from "../src/db/schema";
import { household, signUp, type TestUser } from "./helpers";

/** A stand-in for the Google Calendar API that keeps events in memory. */
const calendars = new Map<string, Map<string, Record<string, unknown>>>();
const calls: string[] = [];
let failNext = 0;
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
    if (req.method === "POST" && url === "/calendars") {
      const id = `cal-${calendars.size + 1}@group.calendar.google.com`;
      calendars.set(id, new Map());
      return send(200, { id, ...body });
    }
    if ((m = /^\/calendars\/([^/]+)$/.exec(url)) && req.method === "DELETE") {
      return send(calendars.delete(m[1]!) ? 204 : 404);
    }
    if ((m = /^\/calendars\/([^/]+)\/events(?:\/([^/]+))?$/.exec(url))) {
      const cal = calendars.get(m[1]!);
      if (!cal) return send(404);
      if (req.method === "POST") return cal.set(String(body.id), body), send(200, body);
      if (req.method === "PUT") return cal.has(m[2]!) ? (cal.set(m[2]!, { ...body, id: m[2] }), send(200, body)) : send(404);
      if (req.method === "DELETE") return send(cal.delete(m[2]!) ? 204 : 410);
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
    expect(aliceCal.has(eventId(meal.id))).toBe(false);
  });

  it("keeps Bob's private meals out of Alice's calendar", async () => {
    const meal = await json<{ id: string }>(
      bob.request("/api/meal-plan", { method: "POST", body: { day: "2027-04-07", title: "Secret snack", shared: false } }),
    );
    await calendarIdle();
    expect(aliceCal.has(eventId(meal.id))).toBe(false);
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
    expect(aliceCal.has(familyEventId(dentist.id))).toBe(false);
  });

  it("takes an event out of the calendar of someone it's no longer shared with", async () => {
    const ev = await json<{ id: string }>(bob.request("/api/events", { method: "POST", body: { title: "Book club", day: "2027-04-12" } }));
    await calendarIdle();
    expect(aliceCal.has(familyEventId(ev.id))).toBe(true);
    await bob.request(`/api/events/${ev.id}`, { method: "PATCH", body: { visibility: "members", sharedWith: [] } });
    await calendarIdle();
    expect(aliceCal.has(familyEventId(ev.id))).toBe(false);
  });

  it("keeps a surprise out of the calendar of the person it's for", async () => {
    const ev = await json<{ id: string }>(
      bob.request("/api/events", { method: "POST", body: { title: "Alice's surprise party", day: "2027-04-13", visibility: "members", sharedWith: [] } }),
    );
    await calendarIdle();
    expect(aliceCal.has(familyEventId(ev.id))).toBe(false);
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
