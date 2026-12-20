import { telemetryBatchSchema } from "@homefarer/shared";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";

import type { AppEnv } from "../app";
import { ipTimeline, personTimeline, visitorReport } from "../analytics/report";
import { analyticsConfig, isAnalyticsAdmin, recordBatch } from "../analytics/visitors";
import { auth } from "../auth";
import { user } from "../db/schema";

/**
 * POST /api/public/visits: the app reports a batch of screens, screen times,
 * actions and errors. Works signed out too (the sign-in screen, share links).
 * Always answers 204, whether or not analytics is on, so the app never has to know.
 */
export const publicVisits = new Hono().post("/", async (c) => {
  const parsed = telemetryBatchSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success || analyticsConfig.mode === "off") return c.body(null, 204);
  const session = await auth.api.getSession({ headers: c.req.raw.headers }).catch(() => null);
  await recordBatch(c, parsed.data, session?.user.id ?? null);
  return c.body(null, 204);
});

/** An address as clientAddress keeps it: at most 64 characters. */
const ipSchema = z.string().trim().min(1).max(64);

const daysSchema = z.coerce.number().int().min(1).max(365).catch(30);

/**
 * GET /api/admin/analytics?days=30: the usage analytics dashboard, and
 * GET /api/admin/analytics/people/:id: one person's recent activity, and
 * GET /api/admin/analytics/ip?ip=…: everything from one IP address (detailed
 * mode; the address goes in the query, since an IPv6 one is full of colons). Only for the people in ANALYTICS_ADMINS; everyone else gets a 404,
 * as if it weren't there.
 */
export const adminAnalytics = new Hono<AppEnv>()
  .use("*", async (c, next) => {
    const { db, viewer } = c.var;
    const [self] = await db.select({ email: user.email }).from(user).where(eq(user.id, viewer.userId));
    if (!isAnalyticsAdmin(self?.email)) return c.json({ error: "Not found" }, 404);
    c.header("Cache-Control", "no-store");
    await next();
  })
  .get("/", async (c) => c.json(await visitorReport(daysSchema.parse(c.req.query("days") ?? 30))))
  .get("/people/:id", async (c) => {
    const timeline = await personTimeline(c.req.param("id"), daysSchema.parse(c.req.query("days") ?? 30));
    return timeline ? c.json(timeline) : c.json({ error: "Not found" }, 404);
  })
  .get("/ip", async (c) => {
    const ip = ipSchema.safeParse(c.req.query("ip"));
    if (!ip.success) return c.json({ error: "Not found" }, 404);
    return c.json(await ipTimeline(ip.data, daysSchema.parse(c.req.query("days") ?? 30)));
  });
