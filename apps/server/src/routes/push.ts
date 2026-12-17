import { and, desc, eq, ne } from "drizzle-orm";
import { Hono } from "hono";
import { notificationSettingsSchema } from "@homefarer/shared";
import { z } from "zod";

import type { AppEnv } from "../app";
import { systemDb } from "../db/request";
import { notificationSetting, pushSubscription } from "../db/schema";
import { isPushService, pushTo, vapidKeys } from "../push";

const subscribeSchema = z.object({
  endpoint: z.string().max(2000),
  keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }),
  device: z.string().trim().max(60).optional(),
});

/** Turning notifications on and off, per device. */
export const push = new Hono<AppEnv>()
  /** The public key a browser needs to subscribe. */
  .get("/key", async (c) => c.json({ publicKey: (await vapidKeys()).publicKey }))

  /** This person's devices with notifications on. */
  .get("/subscriptions", async (c) => {
    const { db } = c.var;
    const rows = await db
      .select({ id: pushSubscription.id, device: pushSubscription.device, createdAt: pushSubscription.createdAt })
      .from(pushSubscription)
      .orderBy(desc(pushSubscription.createdAt));
    return c.json(rows);
  })

  .post("/subscriptions", async (c) => {
    const { db, viewer } = c.var;
    const input = subscribeSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!input.success) return c.json({ error: "That isn't a push subscription" }, 400);
    const { endpoint, keys, device } = input.data;
    if (!isPushService(endpoint)) return c.json({ error: "That push service isn't allowed on this server" }, 400);
    // A browser has one subscription. If someone else signed in on it before, it's this person's now.
    await systemDb.delete(pushSubscription).where(and(eq(pushSubscription.endpoint, endpoint), ne(pushSubscription.userId, viewer.userId)));
    const [row] = await db
      .insert(pushSubscription)
      .values({ userId: viewer.userId, endpoint, p256dh: keys.p256dh, auth: keys.auth, device })
      .onConflictDoUpdate({ target: pushSubscription.endpoint, set: { p256dh: keys.p256dh, auth: keys.auth, device } })
      .returning({ id: pushSubscription.id });
    return c.json({ id: row!.id }, 201);
  })

  /** Turns notifications off for the device with this endpoint (the browser knows its own). */
  .post("/subscriptions/remove", async (c) => {
    const { db } = c.var;
    const input = z.object({ endpoint: z.string().max(2000) }).safeParse(await c.req.json().catch(() => undefined));
    if (!input.success) return c.json({ error: "Which device?" }, 400);
    await db.delete(pushSubscription).where(eq(pushSubscription.endpoint, input.data.endpoint));
    return c.body(null, 204);
  })

  .delete("/subscriptions/:id", async (c) => {
    const { db } = c.var;
    const id = c.req.param("id");
    if (!z.uuid().safeParse(id).success) return c.json({ error: "Not found" }, 404);
    const gone = await db.delete(pushSubscription).where(eq(pushSubscription.id, id)).returning({ id: pushSubscription.id });
    return gone.length ? c.body(null, 204) : c.json({ error: "Not found" }, 404);
  })

  /** Which kinds of notification this person wants. Everything is on until they turn it off. */
  .get("/settings", async (c) => {
    const { db, viewer } = c.var;
    const row = await db.query.notificationSetting.findFirst({ where: eq(notificationSetting.userId, viewer.userId) });
    return c.json({ shoppingTrips: row?.shoppingTrips ?? true });
  })

  .put("/settings", async (c) => {
    const { db, viewer } = c.var;
    const input = notificationSettingsSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!input.success) return c.json({ error: "Those aren't notification settings" }, 400);
    await db
      .insert(notificationSetting)
      .values({ userId: viewer.userId, ...input.data })
      .onConflictDoUpdate({ target: notificationSetting.userId, set: { ...input.data, updatedAt: new Date() } });
    return c.json(input.data);
  })

  /** Sends a test notification to this person's devices. */
  .post("/test", async (c) => {
    pushTo([{ userId: c.var.viewer.userId, message: { title: "Homefarer", body: "Notifications are on for this device.", url: "/household", tag: "test" } }]);
    return c.body(null, 202);
  });
