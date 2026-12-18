import { createHash, createHmac, randomBytes } from "node:crypto";
import { screenPattern } from "@homefarer/shared";
import { eq, lt } from "drizzle-orm";
import type { Context } from "hono";
import { matchedRoutes } from "hono/route";
import { getConnInfo } from "@hono/node-server/conninfo";

import { systemDb } from "../db/request";
import { analyticsEvent, analyticsSalt } from "../db/schema";
import { env } from "../env";

/**
 * Visitor analytics for whoever runs the server. Everything stays in this
 * server's database; nothing goes to another service.
 *
 * What is kept, per screen view or API call: the route pattern (never a real
 * id), the response status and time, a visitor hash, a person key for
 * signed-in requests, the referring site's host name, and the browser, system
 * and device kind.
 *
 * What isn't: IP addresses, user agents, cookies, names or anything a person
 * typed. The visitor hash is sha256(day's salt + IP + user agent), and each
 * day's salt is random and deleted the day after, so the same visitor can't
 * be recognised across days, and a hash can't be turned back into an IP. The
 * person key is a keyed hash of the account id, so signed-in use can be
 * counted (daily, weekly and monthly active people) without names in the table.
 *
 * Requests with Do Not Track or Global Privacy Control set aren't recorded,
 * nor are bots, link previews and command-line tools.
 */

export interface AnalyticsConfig {
  enabled: boolean;
  admins: string[];
  retentionDays: number;
}

export const analyticsConfig: AnalyticsConfig = {
  enabled: env.ANALYTICS === "on",
  admins: env.ANALYTICS_ADMINS,
  retentionDays: env.ANALYTICS_RETENTION_DAYS,
};

/** Whether this person may see the visitor analytics. */
export const isAnalyticsAdmin = (email: string | null | undefined) =>
  Boolean(email) && analyticsConfig.admins.includes(email!.toLowerCase());

const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|embedly|whatsapp|telegram|discord|slack|curl|wget|python|httpclient|okhttp|go-http|java\/|axios|node-fetch|undici|headless|lighthouse|monitor|uptime/i;

/** Whether the request asked not to be tracked, or isn't from a person. */
export function shouldSkip(headers: Headers): boolean {
  if (headers.get("dnt") === "1" || headers.get("sec-gpc") === "1") return true;
  const ua = headers.get("user-agent") ?? "";
  return ua === "" || BOT.test(ua);
}

/** Browser, system and device kind from a user agent: broad names only, no versions. */
export function describeAgent(ua: string, width?: number): { browser: string; os: string; device: string } {
  const browser = /homefarer|expo|okhttp|cfnetwork|darwin/i.test(ua) && !/mozilla/i.test(ua)
    ? "Homefarer app"
    : /edg\//i.test(ua)
      ? "Edge"
      : /opr\/|opera/i.test(ua)
        ? "Opera"
        : /samsungbrowser/i.test(ua)
          ? "Samsung Internet"
          : /firefox|fxios/i.test(ua)
            ? "Firefox"
            : /chrome|crios|chromium/i.test(ua)
              ? "Chrome"
              : /safari/i.test(ua)
                ? "Safari"
                : "Other";
  const os = /iphone|ipad|ipod|ios/i.test(ua)
    ? "iOS"
    : /android/i.test(ua)
      ? "Android"
      : /windows/i.test(ua)
        ? "Windows"
        : /mac os|macintosh|darwin/i.test(ua)
          ? "macOS"
          : /cros/i.test(ua)
            ? "ChromeOS"
            : /linux/i.test(ua)
              ? "Linux"
              : "Other";
  let device: string;
  if (width !== undefined && width > 0) device = width < 600 ? "Phone" : width < 1024 ? "Tablet" : "Computer";
  else if (/ipad|tablet/i.test(ua) || (/android/i.test(ua) && !/mobile/i.test(ua))) device = "Tablet";
  else if (/mobi|iphone|ipod/i.test(ua)) device = "Phone";
  else device = os === "iOS" || os === "Android" ? "Phone" : "Computer";
  return { browser, os, device };
}

/** The referring site's host name, or null for none, a malformed one, or this server itself. */
export function referrerHost(referrer: string | undefined | null): string | null {
  if (!referrer) return null;
  try {
    const host = new URL(referrer).hostname.toLowerCase().replace(/^www\./, "");
    if (!host || host === new URL(env.PUBLIC_URL).hostname.toLowerCase().replace(/^www\./, "")) return null;
    return host.slice(0, 100);
  } catch {
    return null;
  }
}

const utcDay = (d = new Date()) => d.toISOString().slice(0, 10);

let salt: { day: string; value: string } | null = null;

/** Today's salt, made on the first visit of the day, with older salts deleted. */
async function todaysSalt(): Promise<string> {
  const day = utcDay();
  if (salt?.day === day) return salt.value;
  await systemDb.insert(analyticsSalt).values({ day, salt: randomBytes(32).toString("base64") }).onConflictDoNothing();
  const [row] = await systemDb.select().from(analyticsSalt).where(eq(analyticsSalt.day, day));
  await systemDb.delete(analyticsSalt).where(lt(analyticsSalt.day, day));
  salt = { day, value: row!.salt };
  return salt.value;
}

/** The address the request came from, for the visitor hash only. Behind a proxy, its forwarded address. */
function clientAddress(c: Context): string {
  const forwarded = c.req.header("cf-connecting-ip") ?? c.req.header("x-forwarded-for")?.split(",")[0]?.trim();
  if (forwarded) return forwarded;
  try {
    return getConnInfo(c).remote.address ?? "";
  } catch {
    // app.request() in tests has no socket.
    return "";
  }
}

export async function visitorHash(c: Context): Promise<string> {
  const ua = c.req.header("user-agent") ?? "";
  return createHash("sha256").update(`${await todaysSalt()}|${clientAddress(c)}|${ua}`).digest("base64url").slice(0, 22);
}

/** A signed-in person's key: the same every day, but not their id, and only this server (with its secret) can make it. */
export const personKey = (userId: string) =>
  createHmac("sha256", env.BETTER_AUTH_SECRET).update(`analytics:${userId}`).digest("base64url").slice(0, 22);

type Row = typeof analyticsEvent.$inferInsert;

const queue: Row[] = [];
let timer: NodeJS.Timeout | null = null;
let lastPurge = "";

/** Writes what's waiting. Called every few seconds, and by tests. */
export async function flushVisits(): Promise<void> {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  const rows = queue.splice(0, queue.length);
  if (rows.length > 0) await systemDb.insert(analyticsEvent).values(rows);
  // Once a day, delete what's past the retention period.
  const today = utcDay();
  if (lastPurge !== today) {
    lastPurge = today;
    const cutoff = new Date(Date.now() - analyticsConfig.retentionDays * 86_400_000);
    await systemDb.delete(analyticsEvent).where(lt(analyticsEvent.at, cutoff));
  }
}

function enqueue(row: Row) {
  queue.push(row);
  if (queue.length >= 200) void flushVisits().catch(logFailure);
  else if (!timer) {
    timer = setTimeout(() => void flushVisits().catch(logFailure), 5_000);
    timer.unref();
  }
}

const logFailure = (e: unknown) => console.error("Visitor analytics: couldn't save", e);

/** Records a screen the app showed. */
export async function recordPage(
  c: Context,
  visit: { path: string; referrer?: string; width?: number },
  userId: string | null,
): Promise<void> {
  if (!analyticsConfig.enabled || shouldSkip(c.req.raw.headers)) return;
  const agent = describeAgent(c.req.header("user-agent") ?? "", visit.width);
  enqueue({
    kind: "page",
    path: screenPattern(visit.path),
    visitor: await visitorHash(c),
    person: userId ? personKey(userId) : null,
    referrer: referrerHost(visit.referrer),
    ...agent,
  });
}

/** Paths whose calls aren't worth counting: the beacon itself, health checks, the live socket and session polling. */
const NOT_COUNTED = /^\/api\/(public\/visits|health|live)(\/|$)|^\/api\/auth\/get-session/;

/** The API route as a pattern, such as "POST /api/lists/:id/items", from what Hono matched. */
function apiRoute(c: Context): string {
  const path = c.req.path;
  // Better Auth answers everything under /api/auth itself: keep its own (id-free) path.
  if (path.startsWith("/api/auth/")) return `${c.req.method} ${screenPattern(path).replace(/\/\[id\]/g, "/:id")}`;
  const matched = matchedRoutes(c).filter((r) => r.method !== "ALL" && r.path !== "/*");
  const pattern = matched.at(-1)?.path ?? "(no route)";
  return `${c.req.method} ${pattern}`;
}

/** Middleware: counts every API call, after it's answered. */
export async function countApiCall(c: Context, next: () => Promise<void>): Promise<void> {
  if (!analyticsConfig.enabled || NOT_COUNTED.test(c.req.path) || c.req.method === "OPTIONS") return next();
  const started = performance.now();
  await next();
  if (shouldSkip(c.req.raw.headers)) return;
  try {
    const viewer = c.get("viewer") as { userId: string } | undefined;
    const agent = describeAgent(c.req.header("user-agent") ?? "");
    enqueue({
      kind: "api",
      path: apiRoute(c),
      status: c.res.status,
      durationMs: Math.round(performance.now() - started),
      visitor: await visitorHash(c),
      person: viewer ? personKey(viewer.userId) : null,
      ...agent,
    });
  } catch (e) {
    // Analytics never gets in the way of the answer.
    logFailure(e);
  }
}
