import { visitSchema } from "@homefarer/shared";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";

import type { AppEnv } from "../app";
import { visitorReport } from "../analytics/report";
import { analyticsConfig, isAnalyticsAdmin, recordPage } from "../analytics/visitors";
import { auth } from "../auth";
import { user } from "../db/schema";

/**
 * POST /api/public/visits: the app reports a screen it showed. Works signed
 * out too (the sign-in screen, share links). Always answers 204, whether or
 * not analytics is on, so the app never has to know.
 */
export const publicVisits = new Hono().post("/", async (c) => {
  const parsed = visitSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.body(null, 204);
  if (analyticsConfig.enabled) {
    const session = await auth.api.getSession({ headers: c.req.raw.headers }).catch(() => null);
    await recordPage(c, parsed.data, session?.user.id ?? null);
  }
  return c.body(null, 204);
});

/**
 * GET /api/admin/analytics?days=30: the visitor analytics dashboard, only for
 * the people in ANALYTICS_ADMINS. Everyone else gets a 404, as if it weren't there.
 */
export const adminAnalytics = new Hono<AppEnv>().get("/", async (c) => {
  const { db, viewer } = c.var;
  const [self] = await db.select({ email: user.email }).from(user).where(eq(user.id, viewer.userId));
  if (!isAnalyticsAdmin(self?.email)) return c.json({ error: "Not found" }, 404);
  const days = z.coerce.number().int().min(1).max(365).catch(30).parse(c.req.query("days") ?? 30);
  c.header("Cache-Control", "no-store");
  return c.json(await visitorReport(days));
});
