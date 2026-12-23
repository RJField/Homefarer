import type { ServerCheck, ServerStatus } from "@homefarer/shared";
import { asc } from "drizzle-orm";
import nodemailer from "nodemailer";
import { afterEach, describe, expect, it } from "vitest";

import { setAi } from "../src/ai/current";
import { systemDb } from "../src/db/request";
import { user } from "../src/db/schema";
import { env } from "../src/env";
import { useMailTransport } from "../src/mail";
import { isServerAdmin } from "../src/routes/server";
import { fakeAi, signUp } from "./helpers";

afterEach(() => {
  env.SERVER_ADMINS.length = 0;
  useMailTransport(null);
  setAi(null);
});

describe("the server page", () => {
  it("is for the first account when SERVER_ADMINS is unset, and hidden from everyone else", async () => {
    await signUp("someone-first");
    const [first] = await systemDb.select().from(user).orderBy(asc(user.createdAt), asc(user.id)).limit(1);
    expect(await isServerAdmin(first!.id, first!.email)).toBe(true);

    const later = await signUp("server-later");
    expect(await isServerAdmin(later.id, later.email)).toBe(false);
    expect((await later.request("/api/admin/server")).status).toBe(404);
    const me = (await (await later.request("/api/me")).json()) as { serverAdmin?: boolean };
    expect(me.serverAdmin).toBe(false);
  });

  it("is for the people in SERVER_ADMINS when it's set, and only them", async () => {
    const admin = await signUp("server-admin");
    const other = await signUp("server-other");
    env.SERVER_ADMINS.push(admin.email.toLowerCase());

    const me = (await (await admin.request("/api/me")).json()) as { serverAdmin?: boolean };
    expect(me.serverAdmin).toBe(true);
    expect((await other.request("/api/admin/server")).status).toBe(404);

    const res = await admin.request("/api/admin/server");
    expect(res.status).toBe(200);
    const status = (await res.json()) as ServerStatus;
    expect(status).toMatchObject({
      publicUrl: "http://localhost:3000",
      https: false,
      admins: [admin.email.toLowerCase()],
      email: { configured: false, from: null },
      google: { configured: false, redirectUri: "http://localhost:3000/api/auth/callback/google" },
      ai: { provider: "off", model: null },
      backups: { dir: null },
    });
    // Nothing secret goes out.
    expect(JSON.stringify(status)).not.toMatch(/secret|password|BETTER_AUTH/i);
  });

  it("lets only them stop texts, and checks what it's told", async () => {
    const admin = await signUp("server-texts");
    const other = await signUp("server-texts-other");
    env.SERVER_ADMINS.push(admin.email.toLowerCase());
    const put = (u: typeof admin, body: object) => u.request("/api/admin/server/texts", { method: "PUT", body });
    expect((await put(other, { enabled: false })).status).toBe(404);
    expect((await put(admin, {})).status).toBe(400);
    expect((await put(admin, { enabled: "no" })).status).toBe(400);
    expect(await (await put(admin, { enabled: false })).json()).toEqual({ enabled: false, askOutside: true, members: true, aiReads: true, pictures: true });
    const status = (await (await admin.request("/api/admin/server")).json()) as ServerStatus;
    expect(status.texts.settings.enabled).toBe(false);
    expect((await put(admin, { enabled: true })).status).toBe(200);
  });

  it("sends a test email to the admin, or says why it can't", async () => {
    const admin = await signUp("server-mail");
    env.SERVER_ADMINS.push(admin.email.toLowerCase());
    const test = async () => (await (await admin.request("/api/admin/server/test-email", { method: "POST" })).json()) as ServerCheck;

    expect(await test()).toEqual({ ok: false, message: "Email is off: set SMTP_URL to turn it on." });

    const sent: string[] = [];
    const t = nodemailer.createTransport({ jsonTransport: true });
    const send = t.sendMail.bind(t);
    t.sendMail = (async (m: Parameters<typeof send>[0]) => {
      sent.push(String(m.to));
      return send(m);
    }) as typeof t.sendMail;
    useMailTransport(t);
    expect((await test()).ok).toBe(true);
    expect(sent).toEqual([admin.email]);

    const broken = nodemailer.createTransport({ jsonTransport: true });
    broken.sendMail = (async () => {
      throw new Error("535 Authentication failed");
    }) as typeof broken.sendMail;
    useMailTransport(broken);
    expect(await test()).toEqual({ ok: false, message: "The mail server didn't take it: 535 Authentication failed" });
  });

  it("tries the AI, or says why it can't", async () => {
    const admin = await signUp("server-ai");
    env.SERVER_ADMINS.push(admin.email.toLowerCase());
    const test = async () => (await (await admin.request("/api/admin/server/test-ai", { method: "POST" })).json()) as ServerCheck;

    expect(await test()).toEqual({ ok: false, message: "AI is off: set AI_PROVIDER to turn it on." });
    setAi(fakeAi(async () => ({ ok: true })));
    expect((await test()).ok).toBe(true);
    setAi(fakeAi(async () => {
      throw new Error("connect ECONNREFUSED");
    }));
    const failed = await test();
    expect(failed.ok).toBe(false);
    expect(failed.message).toContain("ECONNREFUSED");
  });
});
