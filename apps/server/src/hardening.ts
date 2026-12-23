import { MAX_PHOTOS_BYTES } from "@homefarer/shared";
import type { MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";

import { env } from "./env";
import { MAX_PDF_BYTES } from "./recipes/pdf-text";

/**
 * Protections every response and every request gets, whatever the route:
 * browser security headers, a cap on how big a request can be, and a check
 * that a change really comes from the app and not from another website.
 */

const publicOrigin = new URL(env.PUBLIC_URL).origin;

/** Where the app runs: this server's own address, the extra origins in .env, and the phone apps' own scheme. */
const appOrigins = new Set([publicOrigin, "homefarer://", ...env.TRUSTED_ORIGINS.map((o) => o.replace(/\/$/, ""))]);

/**
 * Headers that tell browsers to be careful with this site: don't guess file
 * types, don't show it inside another site's frame (clickjacking), only send
 * the origin to other sites, and stay on https once there.
 */
export const securityHeaders: MiddlewareHandler = async (c, next) => {
  await next();
  const set = (name: string, value: string) => {
    if (!c.res.headers.has(name)) c.res.headers.set(name, value);
  };
  set("X-Content-Type-Options", "nosniff");
  set("Referrer-Policy", "strict-origin-when-cross-origin");
  set("X-Frame-Options", "DENY");
  set("Content-Security-Policy", "frame-ancestors 'none'");
  if (publicOrigin.startsWith("https:")) set("Strict-Transport-Security", "max-age=15552000");
};

/** The largest request the API reads. A recipe PDF or photos may be bigger; nothing else comes close. */
export const MAX_BODY_BYTES = 2 * 1024 * 1024;
const tooBig = (max: number, error = "That request is too big"): MiddlewareHandler =>
  bodyLimit({ maxSize: max, onError: (c) => c.json({ error }, 413) });
const pdfLimit = tooBig(MAX_PDF_BYTES + 64 * 1024, "That PDF is too big (10 MB at most)");
const photosLimit = tooBig(MAX_PHOTOS_BYTES + 64 * 1024, "Those photos are too big together");
/** Routes that take photos of pages. */
const PHOTO_UPLOADS = new Set(["/api/recipes/import/photos", "/api/letters/read/photos"]);
/** The texting service's deliveries, with pictures written out as text: a phone's picture message is about 1 MB at most. */
export const MAX_TEXT_DELIVERY_BYTES = 8 * 1024 * 1024;
const textLimit = tooBig(MAX_TEXT_DELIVERY_BYTES);
const apiLimit = tooBig(MAX_BODY_BYTES);

/**
 * Caps every request body, including ones sent without a length (chunked),
 * which would otherwise be read into memory however big they are.
 */
export const requestSizeLimit: MiddlewareHandler = (c, next) =>
  (c.req.path === "/api/recipes/import/pdf" ? pdfLimit : PHOTO_UPLOADS.has(c.req.path) ? photosLimit : c.req.path === "/api/public/texts/incoming" ? textLimit : apiLimit)(c, next);

/**
 * Cross-site request forgery: another website the person has open can make
 * their browser send a form or a plain-text POST here, with their cookie.
 * Browsers always name the page's origin on such a request, so a change is
 * refused when it names any origin but the app's. The phone apps send no
 * Origin (or their own scheme) and add the cookie themselves, so they're
 * unaffected. Sign-in routes do the same check inside Better Auth.
 */
export const sameOriginChanges: MiddlewareHandler = async (c, next) => {
  if (/^(GET|HEAD|OPTIONS)$/.test(c.req.method)) return next();
  if (c.req.path.startsWith("/api/auth/")) return next();
  const origin = c.req.header("origin");
  // Without an Origin, a browser still says whether the request came from another site.
  const refused = origin !== undefined ? !appOrigins.has(origin) : c.req.header("sec-fetch-site") === "cross-site";
  if (refused) return c.json({ error: "Changes can only come from the app" }, 403);
  return next();
};
