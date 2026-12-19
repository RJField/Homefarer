import { createHash, createHmac, randomBytes } from "node:crypto";
import { screenPattern, type AnalyticsMode, type TelemetryBatch } from "@homefarer/shared";
import { and, eq, inArray, isNotNull, lt, or } from "drizzle-orm";
import type { Context } from "hono";
import { matchedRoutes } from "hono/route";
import { getConnInfo } from "@hono/node-server/conninfo";

import type { Db } from "../db";
import { systemDb } from "../db/request";
import { analyticsEvent, analyticsOptOut, analyticsSalt } from "../db/schema";
import { env } from "../env";

/**
 * Usage analytics for whoever runs the server. Everything stays in this
 * server's database; nothing goes to another service. Two levels:
 *
 * ANALYTICS=on, anonymous: per screen view, action or API call, the route
 * pattern (never a real id), the response status and time, a visitor hash,
 * a person key for signed-in requests, the referring site's host name, and
 * the browser, system and device kind. The visitor hash is sha256(day's salt
 * + IP + user agent); each day's salt is random and deleted the day after, so
 * a visitor can't be recognised across days, and a hash can't be turned back
 * into an IP. The person key is a keyed hash of the account id.
 *
 * ANALYTICS=detailed, full telemetry: the same, plus a lasting id the device
 * keeps (the visitor), the sitting in the app (the session), the signed-in
 * account itself, the IP address, the full user agent, the app's platform and version, every
 * screen's time and every client error. That's what retention, funnels,
 * screen flows and per-person timelines need. People can opt out on their
 * Household page, and then nothing of theirs is recorded.
 *
 * Detailed mode also keeps the IP address each request came from (see
 * clientAddress for how it's read behind a proxy). The anonymous mode never
 * stores one. Neither mode stores anything a person typed.
 * Requests with Do Not Track or Global Privacy Control set aren't recorded,
 * nor are bots, link previews and command-line tools. Rows are deleted after
 * ANALYTICS_RETENTION_DAYS.
 */

export interface AnalyticsConfig {
  mode: AnalyticsMode;
  admins: string[];
  retentionDays: number;
}

export const analyticsConfig: AnalyticsConfig = {
  mode: env.ANALYTICS,
  admins: env.ANALYTICS_ADMINS,
  retentionDays: env.ANALYTICS_RETENTION_DAYS,
};

const enabled = () => analyticsConfig.mode !== "off";
const detailed = () => analyticsConfig.mode === "detailed";

/**
 * People who opted out of detailed analytics. Read once, then kept up to date
 * by setOptOut; read again every few minutes in case another server process
 * changed it.
 */
let optedOut: { ids: Set<string>; readAt: number } | null = null;

async function optedOutIds(): Promise<Set<string>> {
  if (!optedOut || Date.now() - optedOut.readAt > 5 * 60_000) {
    const rows = await systemDb.select({ userId: analyticsOptOut.userId }).from(analyticsOptOut);
    optedOut = { ids: new Set(rows.map((r) => r.userId)), readAt: Date.now() };
  }
  return optedOut.ids;
}

/** Keeps the opt-out list in step after someone changes theirs (the row itself is written in their request). */
export function rememberOptOut(userId: string, out: boolean) {
  if (!optedOut) return;
  if (out) optedOut.ids.add(userId);
  else optedOut.ids.delete(userId);
}

/** Accounts deleted while this server has been running: nothing more of theirs is recorded, even from a request already under way. */
const forgotten = new Set<string>();

/** Whether nothing of this person may be recorded: their account is gone, or they opted out and the server is in detailed mode. */
async function leftOut(userId: string | null): Promise<boolean> {
  if (userId !== null && forgotten.has(userId)) return true;
  return detailed() && userId !== null && (await optedOutIds()).has(userId);
}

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

/**
 * The address the request came from: the visitor hash in the anonymous mode,
 * kept as is in detailed mode. Behind Cloudflare or another proxy, the
 * address the proxy forwards (CF-Connecting-IP, X-Real-IP, then the first
 * X-Forwarded-For); otherwise the connection's own.
 */
export function clientAddress(c: Context): string {
  const forwarded =
    c.req.header("cf-connecting-ip") ?? c.req.header("x-real-ip") ?? c.req.header("x-forwarded-for")?.split(",")[0]?.trim();
  if (forwarded) return forwarded.slice(0, 64);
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

/**
 * Deletes everything analytics holds about a person whose account is being
 * deleted: the rows with their account (and the device, IP address and user
 * agent on them), the rows with their person key from the anonymous mode,
 * and the signed-out rows of the same sittings in the app. Also drops what's
 * still waiting to be written. Takes the transaction that deletes the account,
 * so both happen or neither does.
 */
export async function forgetPerson(tx: Db, userId: string): Promise<void> {
  forgotten.add(userId);
  const key = personKey(userId);
  const theirs = (r: Row) => r.userId === userId || r.person === key;
  for (let i = queue.length - 1; i >= 0; i--) if (theirs(queue[i]!)) queue.splice(i, 1);
  const sittings = tx
    .selectDistinct({ session: analyticsEvent.session })
    .from(analyticsEvent)
    .where(and(eq(analyticsEvent.userId, userId), isNotNull(analyticsEvent.session)));
  await tx
    .delete(analyticsEvent)
    .where(or(eq(analyticsEvent.userId, userId), eq(analyticsEvent.person, key), inArray(analyticsEvent.session, sittings)));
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

/** Who sent a request and from what, in the current mode. */
async function identify(
  c: Context,
  userId: string | null,
  client: { visitor?: string; session?: string; width?: number; platform?: string; appVersion?: string },
): Promise<Partial<Row> & { visitor: string }> {
  const ua = c.req.header("user-agent") ?? "";
  const country = c.req.header("cf-ipcountry")?.toUpperCase();
  const base = {
    ...describeAgent(ua, client.width),
    platform: client.platform ?? null,
    appVersion: client.appVersion?.slice(0, 40) ?? null,
    country: country && /^[A-Z]{2}$/.test(country) && country !== "XX" ? country : null,
    person: userId ? personKey(userId) : null,
  };
  if (!detailed()) return { ...base, visitor: await visitorHash(c) };
  return {
    ...base,
    visitor: client.visitor ?? (await visitorHash(c)),
    session: client.session ?? null,
    userId,
    userAgent: ua.slice(0, 400) || null,
    ip: clientAddress(c) || null,
  };
}

/** The time the app says something happened, if it's within the last hour; otherwise now. */
function when(at: number | undefined): Date {
  const now = Date.now();
  return at !== undefined && at <= now + 60_000 && at >= now - 3_600_000 ? new Date(Math.min(at, now)) : new Date(now);
}

/** Records what the app reported: screens, screen times, actions and errors. */
export async function recordBatch(c: Context, batch: TelemetryBatch, userId: string | null): Promise<void> {
  if (!enabled() || shouldSkip(c.req.raw.headers) || (await leftOut(userId))) return;
  const firstPage = batch.events.find((e) => e.type === "page");
  const who = await identify(c, userId, { ...batch, width: firstPage?.type === "page" ? firstPage.width : undefined });
  for (const e of batch.events) {
    const at = when(e.at);
    switch (e.type) {
      case "page":
        enqueue({ ...who, at, kind: "page", path: screenPattern(e.path), referrer: referrerHost(e.referrer) });
        break;
      case "timing":
        enqueue({ ...who, at, kind: "timing", path: screenPattern(e.path), durationMs: e.durationMs });
        break;
      case "event":
        enqueue({ ...who, at, kind: "event", path: e.path ? screenPattern(e.path) : "", name: e.name, props: e.props ?? null });
        break;
      case "error":
        enqueue({
          ...who, at, kind: "error", path: e.path ? screenPattern(e.path) : "",
          name: e.message.slice(0, 300),
          // Stacks only in detailed mode: they're long, and only useful to someone fixing the app.
          props: detailed() && e.stack ? { stack: e.stack.slice(0, 4000) } : null,
        });
        break;
    }
  }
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
  if (!enabled() || NOT_COUNTED.test(c.req.path) || c.req.method === "OPTIONS") return next();
  const started = performance.now();
  await next();
  if (shouldSkip(c.req.raw.headers)) return;
  try {
    const userId = (c.get("viewer") as { userId: string } | undefined)?.userId ?? null;
    if (await leftOut(userId)) return;
    // In detailed mode the app names its device id and session on every call (see apps/mobile/src/lib/api.ts).
    const id = (name: string) => {
      const v = c.req.header(name);
      return v && /^[A-Za-z0-9_-]{8,64}$/.test(v) ? v : undefined;
    };
    const who = await identify(c, userId, {
      visitor: id("x-homefarer-visitor"),
      session: id("x-homefarer-session"),
      platform: ["web", "ios", "android"].find((p) => p === c.req.header("x-homefarer-platform")),
      appVersion: c.req.header("x-homefarer-version"),
    });
    enqueue({ ...who, kind: "api", path: apiRoute(c), status: c.res.status, durationMs: Math.round(performance.now() - started) });
  } catch (e) {
    // Analytics never gets in the way of the answer.
    logFailure(e);
  }
}
