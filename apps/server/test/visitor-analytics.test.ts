import type { IpTimeline, Me, PersonTimeline, VisitorReport } from "@homefarer/shared";
import { screenPattern } from "@homefarer/shared";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { analyticsConfig, describeAgent, flushVisits, personKey, referrerHost, shouldSkip } from "../src/analytics/visitors";
import { app } from "../src/app";
import { db } from "../src/db";
import { asUser } from "../src/db/request";
import { analyticsEvent } from "../src/db/schema";
import { signUp, type TestUser } from "./helpers";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36";

/** One screen view, or a whole batch when given `events`. */
const visit = (body: Record<string, unknown>, headers: Record<string, string> = {}) =>
  app.request("/api/public/visits", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "http://localhost:3000", "User-Agent": IPHONE, "X-Forwarded-For": "203.0.113.5", ...headers },
    body: JSON.stringify("events" in body || "nope" in body ? body : { events: [{ type: "page", ...body }] }),
  });

/** A signed-in call from a browser (the test helper sends no user agent, which isn't counted). */
const asApp = (who: TestUser, path: string) =>
  app.request(path, { headers: { Cookie: who.cookie, "User-Agent": MAC, Origin: "http://localhost:3000" } });

let admin: TestUser, someone: TestUser;
const saved = { ...analyticsConfig };

beforeAll(async () => {
  [admin, someone] = await Promise.all([signUp("Admin"), signUp("Someone")]);
  Object.assign(analyticsConfig, { mode: "on", admins: [admin.email.toLowerCase()] });
  await db.delete(analyticsEvent);
});

afterAll(async () => {
  Object.assign(analyticsConfig, saved);
  await db.delete(analyticsEvent);
});

describe("visitor analytics helpers", () => {
  it("keeps only route patterns, never ids or tokens", () => {
    expect(screenPattern("/lists/3f2b8c1e-0f4a-4b7e-9c1d-2a3b4c5d6e7f?x=1")).toBe("/lists/[id]");
    expect(screenPattern("/s/AbCdEf9hIjKlMnOpQrSt")).toBe("/s/[id]");
    expect(screenPattern("/api/auth/passkey/list-user-passkeys")).toBe("/api/auth/passkey/list-user-passkeys");
    expect(screenPattern("(tabs)/index")).toBe("/");
    expect(screenPattern("recipes/[id]")).toBe("/recipes/[id]");
  });

  it("names browsers broadly and skips bots and people who asked not to be tracked", () => {
    expect(describeAgent(IPHONE)).toEqual({ browser: "Safari", os: "iOS", device: "Phone" });
    expect(describeAgent(MAC, 1440)).toEqual({ browser: "Chrome", os: "macOS", device: "Computer" });
    expect(shouldSkip(new Headers({ "user-agent": "Googlebot/2.1" }))).toBe(true);
    expect(shouldSkip(new Headers({ "user-agent": IPHONE, dnt: "1" }))).toBe(true);
    expect(shouldSkip(new Headers({ "user-agent": IPHONE, "sec-gpc": "1" }))).toBe(true);
    expect(shouldSkip(new Headers({ "user-agent": IPHONE }))).toBe(false);
  });

  it("keeps only the referring site's host, and not this server's own", () => {
    expect(referrerHost("https://www.example.org/some/page?q=secret")).toBe("example.org");
    expect(referrerHost("http://localhost:3000/lists")).toBeNull();
    expect(referrerHost("not a url")).toBeNull();
  });
});

describe("visitor analytics", () => {
  it("records screens and API calls without IP addresses, user agents or ids", async () => {
    expect((await visit({ path: "/sign-in", referrer: "https://search.example/?q=homefarer", width: 390 })).status).toBe(204);
    expect((await visit({ path: "/lists/3f2b8c1e-0f4a-4b7e-9c1d-2a3b4c5d6e7f" })).status).toBe(204);
    // A second visitor, on a computer.
    await visit({ path: "/sign-in", width: 1440 }, { "User-Agent": MAC, "X-Forwarded-For": "198.51.100.7" });
    // Not recorded: Do Not Track, a bot, and nonsense.
    await visit({ path: "/sign-in" }, { DNT: "1" });
    await visit({ path: "/sign-in" }, { "User-Agent": "curl/8.0" });
    expect((await visit({ nope: true })).status).toBe(204);
    // A signed-in person using a feature.
    await asApp(someone, "/api/lists");
    await flushVisits();

    const rows = await db.select().from(analyticsEvent);
    expect(rows.filter((r) => r.kind === "page").map((r) => r.path).sort()).toEqual(["/lists/[id]", "/sign-in", "/sign-in"]);
    const api = rows.find((r) => r.kind === "api" && r.path === "GET /api/lists");
    expect(api).toMatchObject({ status: 200, person: personKey(someone.id) });
    const stored = JSON.stringify(rows);
    expect(stored).not.toContain("203.0.113.5");
    expect(stored).not.toContain("Mozilla");
    expect(stored).not.toContain(someone.id);
    expect(stored).not.toContain("q=homefarer");
    expect(rows.find((r) => r.referrer)?.referrer).toBe("search.example");
  });

  it("shows the dashboard only to the people named in ANALYTICS_ADMINS", async () => {
    expect((await someone.request("/api/admin/analytics")).status).toBe(404);
    expect(((await (await someone.request("/api/me")).json()) as Me).analyticsAdmin).toBe(false);
    expect(((await (await admin.request("/api/me")).json()) as Me).analyticsAdmin).toBe(true);

    const res = await admin.request("/api/admin/analytics?days=7");
    expect(res.status).toBe(200);
    const report = (await res.json()) as VisitorReport;
    expect(report.summary).toMatchObject({ visitors: 2, pageviews: 3, bounceRate: 0.5 });
    expect(report.summary.signedInPeople).toBeGreaterThanOrEqual(1);
    expect(report.pages[0]).toEqual({ path: "/sign-in", views: 2, visitors: 2 });
    expect(report.entryPages[0]).toEqual({ path: "/sign-in", visitors: 2 });
    expect(report.referrers).toEqual([{ host: "search.example", visitors: 1 }]);
    expect(report.devices.map((d) => d.name).sort()).toEqual(["Computer", "Phone"]);
    expect(report.features.some((f) => f.route === "GET /api/lists")).toBe(true);
    expect(report.daily).toHaveLength(8);
    expect(report.hourly).toEqual([]);

    // The last 24 hours come hour by hour too.
    const day = (await (await admin.request("/api/admin/analytics?days=1")).json()) as VisitorReport;
    expect(day.hourly).toHaveLength(25);
    expect(day.hourly.reduce((a, h) => a + h.pageviews, 0)).toBe(3);
    expect(day.summary.pageviews).toBe(3);
    expect(report.hours.reduce((a, b) => a + b, 0)).toBe(2);
  });

  it("keeps the data away from signed-in requests' database role", async () => {
    await expect(asUser(someone.id, (tx) => tx.execute(sql`select count(*) from analytics_event`))).rejects.toThrow();
  });

  it("records nothing when it's off", async () => {
    analyticsConfig.mode = "off";
    const before = (await db.select().from(analyticsEvent)).length;
    await visit({ path: "/sign-in" });
    await asApp(someone, "/api/lists");
    await flushVisits();
    expect((await db.select().from(analyticsEvent)).length).toBe(before);
    analyticsConfig.mode = "on";
  });
});

describe("detailed analytics", () => {
  const device = "dev_1234567890abcdef";
  const sitting = "ses_1234567890abcdef";
  let robin: TestUser;

  beforeAll(async () => {
    analyticsConfig.mode = "detailed";
    robin = await signUp("Detailed");
  });
  afterAll(() => {
    analyticsConfig.mode = "on";
  });

  const batch = (who: TestUser | null, events: unknown[]) =>
    app.request("/api/public/visits", {
      method: "POST",
      headers: {
        "Content-Type": "application/json", Origin: "http://localhost:3000", "User-Agent": IPHONE, "CF-IPCountry": "nz",
        "CF-Connecting-IP": "198.51.100.42",
        ...(who ? { Cookie: who.cookie } : {}),
      },
      body: JSON.stringify({ visitor: device, session: sitting, platform: "web", appVersion: "1.2.3", events }),
    });

  it("keeps the device, the session, the account and what happened", async () => {
    const t = Date.now();
    expect(
      (await batch(robin, [
        { type: "page", path: "/lists", at: t - 5000 },
        { type: "timing", path: "/lists", durationMs: 4000, at: t - 1000 },
        { type: "page", path: "/plan", at: t - 900 },
        { type: "event", name: "theme_changed", props: { theme: "lantern" }, at: t - 800 },
        { type: "error", message: "Cannot read x of undefined", stack: "at Plan (plan.tsx:10)", path: "/plan", at: t - 700 },
      ])).status,
    ).toBe(204);
    // An API call from the app carries the same device and session.
    await app.request("/api/lists", {
      headers: {
        Cookie: robin.cookie, "User-Agent": IPHONE, Origin: "http://localhost:3000",
        "X-Homefarer-Visitor": device, "X-Homefarer-Session": sitting, "X-Homefarer-Platform": "web",
      },
    });
    await flushVisits();

    const rows = await db.select().from(analyticsEvent).where(eq(analyticsEvent.userId, robin.id));
    expect(rows).toHaveLength(6);
    expect(rows.every((r) => r.visitor === device && r.session === sitting)).toBe(true);
    expect(rows.find((r) => r.kind === "event")).toMatchObject({ name: "theme_changed", props: { theme: "lantern" }, country: "NZ", appVersion: "1.2.3" });
    expect(rows.find((r) => r.kind === "error")?.props).toEqual({ stack: "at Plan (plan.tsx:10)" });
    expect(rows.find((r) => r.kind === "page")).toMatchObject({ userAgent: IPHONE, ip: "198.51.100.42" });
  });

  it("reports sessions, flows, actions, errors, the funnel, retention and each person", async () => {
    const report = (await (await admin.request("/api/admin/analytics?days=7")).json()) as VisitorReport;
    expect(report.mode).toBe("detailed");
    expect(report.sessions.count).toBeGreaterThanOrEqual(1);
    expect(report.flows).toContainEqual({ from: "/lists", to: "/plan", count: 1 });
    expect(report.events).toContainEqual(expect.objectContaining({ name: "theme_changed", count: 1 }));
    expect(report.errors[0]).toMatchObject({ message: "Cannot read x of undefined", stack: "at Plan (plan.tsx:10)", path: "/plan" });
    expect(report.screenTime).toContainEqual({ path: "/lists", views: 1, avgMs: 4000, totalMs: 4000 });
    expect(report.countries).toContainEqual({ name: "NZ", visitors: 1 });
    expect(report.funnel[0]).toEqual({ step: "Used the app", people: 1 });
    expect(report.retention.at(-1)).toMatchObject({ people: 1 });
    expect(report.people).toContainEqual(expect.objectContaining({ userId: robin.id, name: "Detailed", screens: 2, actions: 1, errors: 1, apiCalls: 1 }));
    expect(report.features.find((f) => f.route === "GET /api/lists")?.label).toBe("Looked at lists");
    expect(report.ips).toContainEqual(expect.objectContaining({ ip: "198.51.100.42", people: 1 }));
    expect(report.people.find((p) => p.userId === robin.id)?.ip).toBe("198.51.100.42");

    const timeline = (await (await admin.request(`/api/admin/analytics/people/${robin.id}`)).json()) as PersonTimeline;
    expect(timeline.events.map((e) => e.kind)).toEqual(["api", "error", "event", "page", "timing", "page"]);
    expect((await robin.request(`/api/admin/analytics/people/${robin.id}`)).status).toBe(404);

    const ip = report.ips.find((r) => r.ip === "198.51.100.42");
    // The API call above came without a forwarded address, so only the batch is from this one.
    expect(ip).toMatchObject({ screens: 2, apiCalls: 0 });
    const fromIp = (await (await admin.request("/api/admin/analytics/ip?ip=198.51.100.42")).json()) as IpTimeline;
    expect(fromIp.people).toEqual([{ userId: robin.id, name: "Detailed", email: expect.any(String) }]);
    expect(fromIp.events.map((e) => e.kind)).toEqual(["error", "event", "page", "timing", "page"]);
    expect(fromIp.events.every((e) => e.userId === robin.id && e.ip === "198.51.100.42")).toBe(true);
    const elsewhere = (await (await admin.request("/api/admin/analytics/ip?ip=203.0.113.9")).json()) as IpTimeline;
    expect(elsewhere.events).toEqual([]);
    expect((await admin.request("/api/admin/analytics/ip")).status).toBe(404);
    expect((await robin.request("/api/admin/analytics/ip?ip=198.51.100.42")).status).toBe(404);
  });

  it("records nothing of someone who opted out", async () => {
    expect((await robin.request("/api/me/analytics", { method: "PUT", body: { optOut: true } })).status).toBe(200);
    expect(((await (await robin.request("/api/me")).json()) as Me).analyticsOptOut).toBe(true);
    const before = (await db.select().from(analyticsEvent).where(eq(analyticsEvent.userId, robin.id))).length;
    await batch(robin, [{ type: "page", path: "/chores" }]);
    await app.request("/api/lists", { headers: { Cookie: robin.cookie, "User-Agent": IPHONE, Origin: "http://localhost:3000" } });
    await flushVisits();
    const all = await db.select().from(analyticsEvent);
    expect(all.filter((r) => r.userId === robin.id)).toHaveLength(before);
    expect(all.some((r) => r.path === "/chores")).toBe(false);

    await robin.request("/api/me/analytics", { method: "PUT", body: { optOut: false } });
    await batch(robin, [{ type: "page", path: "/chores" }]);
    await flushVisits();
    expect((await db.select().from(analyticsEvent).where(eq(analyticsEvent.userId, robin.id))).length).toBe(before + 1);
  });

  it("keeps the anonymous mode anonymous", async () => {
    analyticsConfig.mode = "on";
    await batch(robin, [{ type: "page", path: "/events" }]);
    await flushVisits();
    const [row] = await db.select().from(analyticsEvent).where(eq(analyticsEvent.path, "/events"));
    expect(row).toMatchObject({ userId: null, session: null, userAgent: null, ip: null });
    expect(row!.visitor).not.toBe(device);
    analyticsConfig.mode = "detailed";
  });
});
