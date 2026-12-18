import type { Me, VisitorReport } from "@homefarer/shared";
import { screenPattern } from "@homefarer/shared";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { analyticsConfig, describeAgent, flushVisits, personKey, referrerHost, shouldSkip } from "../src/analytics/visitors";
import { app } from "../src/app";
import { db } from "../src/db";
import { asUser } from "../src/db/request";
import { analyticsEvent } from "../src/db/schema";
import { signUp, type TestUser } from "./helpers";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36";

const visit = (body: unknown, headers: Record<string, string> = {}) =>
  app.request("/api/public/visits", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "http://localhost:3000", "User-Agent": IPHONE, "X-Forwarded-For": "203.0.113.5", ...headers },
    body: JSON.stringify(body),
  });

/** A signed-in call from a browser (the test helper sends no user agent, which isn't counted). */
const asApp = (who: TestUser, path: string) =>
  app.request(path, { headers: { Cookie: who.cookie, "User-Agent": MAC, Origin: "http://localhost:3000" } });

let admin: TestUser, someone: TestUser;
const saved = { ...analyticsConfig };

beforeAll(async () => {
  [admin, someone] = await Promise.all([signUp("Admin"), signUp("Someone")]);
  Object.assign(analyticsConfig, { enabled: true, admins: [admin.email.toLowerCase()] });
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
    expect(report.hours.reduce((a, b) => a + b, 0)).toBe(2);
  });

  it("keeps the data away from signed-in requests' database role", async () => {
    await expect(asUser(someone.id, (tx) => tx.execute(sql`select count(*) from analytics_event`))).rejects.toThrow();
  });

  it("records nothing when it's off", async () => {
    analyticsConfig.enabled = false;
    const before = (await db.select().from(analyticsEvent)).length;
    await visit({ path: "/sign-in" });
    await asApp(someone, "/api/lists");
    await flushVisits();
    expect((await db.select().from(analyticsEvent)).length).toBe(before);
    analyticsConfig.enabled = true;
  });
});
