import { textSettingsSchema, type ServerCheck, type ServerStatus } from "@homefarer/shared";
import { asc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";

import type { AppEnv } from "../app";
import { aiFailure } from "../ai/provider";
import { currentAi } from "../ai/current";
import { signInOptions } from "../auth";
import { backupConfig, latestBackup } from "../backup";
import { systemDb } from "../db/request";
import { user } from "../db/schema";
import { env } from "../env";
import { mailEnabled, mailFrom, sendMailOrThrow } from "../mail";
import { incomingUrl, textChannel } from "../text/channel";
import { changeTextSettings, textSettings } from "../text/settings";
import { serverVersion } from "../version";

/**
 * Whether this person runs the server: they're in SERVER_ADMINS, or, when
 * that's unset, theirs is the first account made here (on a self-hosted
 * server, whoever set it up).
 */
export async function isServerAdmin(userId: string, email: string | null | undefined): Promise<boolean> {
  if (env.SERVER_ADMINS.length > 0) return Boolean(email && env.SERVER_ADMINS.includes(email.toLowerCase()));
  return (await firstAccount()) === userId;
}

// The first account never changes once there is one, so it's looked up once. This runs inside a request's
// transaction (GET /api/me), and every lookup would need a second database connection while holding the first.
let first: string | null = null;
async function firstAccount(): Promise<string | null> {
  if (first) return first;
  const [row] = await systemDb.select({ id: user.id }).from(user).orderBy(asc(user.createdAt), asc(user.id)).limit(1);
  first = row?.id ?? null;
  return first;
}

const origin = new URL(env.PUBLIC_URL).origin;

/**
 * GET /api/admin/server: how this server is set up. POST .../test-email and
 * .../test-ai try those for real. Only for whoever runs the server; everyone
 * else gets a 404, as if it weren't there.
 */
export const adminServer = new Hono<AppEnv>()
  .use("*", async (c, next) => {
    const { db, viewer } = c.var;
    const [self] = await db.select({ email: user.email }).from(user).where(eq(user.id, viewer.userId));
    if (!(await isServerAdmin(viewer.userId, self?.email))) return c.json({ error: "Not found" }, 404);
    c.header("Cache-Control", "no-store");
    await next();
  })

  .get("/", async (c) => {
    const backups = backupConfig();
    const latest = backups.dir ? await latestBackup(backups.dir) : null;
    const status: ServerStatus = {
      version: serverVersion,
      publicUrl: origin,
      https: origin.startsWith("https:"),
      signUps: env.SIGN_UPS,
      admins: env.SERVER_ADMINS.length > 0 ? env.SERVER_ADMINS : null,
      email: { configured: mailEnabled(), from: mailEnabled() ? mailFrom : null },
      google: { configured: signInOptions.google, redirectUri: `${origin}/api/auth/callback/google`, origin },
      apple: { configured: signInOptions.apple, returnUrl: `${origin}/api/auth/callback/apple` },
      ai: {
        provider: currentAi() ? env.AI_PROVIDER : "off",
        model: currentAi()?.name.replace(/^[^:]+:/, "") ?? null,
        limitPerHour: env.AI_LIMIT_PER_HOUR,
      },
      texts: { provider: textChannel()?.name ?? "off", incomingUrl, limitPerDay: env.TEXT_LIMIT_PER_DAY, pictureDays: env.TEXT_PICTURE_DAYS, settings: await textSettings(c.var.db) },
      push: {
        keys: env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY ? "environment" : "generated",
        subject: env.VAPID_SUBJECT ?? null,
      },
      backups: {
        dir: backups.dir,
        hour: backups.hour,
        keepDays: backups.keepDays,
        keepWeeks: backups.keepWeeks,
        latest: latest ? { name: latest.name, at: latest.at.toISOString() } : null,
      },
      analytics: env.ANALYTICS,
    };
    return c.json(status);
  })

  /** Turns texting, or one use of it, off or on. Counts from the next text, without a restart. */
  .put("/texts", async (c) => {
    const input = textSettingsSchema.partial().strict().safeParse(await c.req.json().catch(() => undefined));
    if (!input.success || Object.keys(input.data).length === 0) return c.json({ error: "Say what to turn on or off" }, 400);
    return c.json(await changeTextSettings(input.data));
  })

  /** Sends a test email to the person asking. */
  .post("/test-email", async (c) => {
    const { db, viewer } = c.var;
    const [self] = await db.select({ email: user.email }).from(user).where(eq(user.id, viewer.userId));
    if (!mailEnabled()) return c.json<ServerCheck>({ ok: false, message: "Email is off: set SMTP_URL to turn it on." });
    try {
      await sendMailOrThrow({
        to: self!.email,
        subject: "Homefarer test email",
        text: `This is a test from your Homefarer at ${origin}. Email works: invitations and "forgot password" links will arrive like this one.`,
      });
      return c.json<ServerCheck>({ ok: true, message: `Sent to ${self!.email}. Check that it arrived, and not in spam.` });
    } catch (e) {
      return c.json<ServerCheck>({ ok: false, message: `The mail server didn't take it: ${e instanceof Error ? e.message : String(e)}` });
    }
  })

  /** Asks the server's AI one small question. */
  .post("/test-ai", async (c) => {
    const ai = currentAi();
    if (!ai) return c.json<ServerCheck>({ ok: false, message: "AI is off: set AI_PROVIDER to turn it on." });
    try {
      const answer = await ai.structured({
        system: "You are checking that a connection works. Answer in the JSON shape asked for.",
        text: "Reply with ok set to true.",
        schema: z.object({ ok: z.boolean() }),
      });
      return c.json<ServerCheck>(
        answer.ok ? { ok: true, message: `${ai.name} answered.` } : { ok: false, message: `${ai.name} answered, but not as expected.` },
      );
    } catch (e) {
      return c.json<ServerCheck>({ ok: false, message: aiFailure(ai, "the server page's test", e) });
    }
  });
