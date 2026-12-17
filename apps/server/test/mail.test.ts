import nodemailer, { type SendMailOptions } from "nodemailer";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { app } from "../src/app";
import { useMailTransport } from "../src/mail";
import { household, signUp } from "./helpers";

type Sent = { to: string; subject: string; text: string; html?: string; from: string };
let sent: Sent[] = [];

/** Records messages instead of sending them. */
function recordingTransport() {
  const t = nodemailer.createTransport({ jsonTransport: true });
  const send = t.sendMail.bind(t);
  t.sendMail = (async (m: SendMailOptions) => {
    sent.push({ to: String(m.to), subject: String(m.subject), text: String(m.text), html: m.html as string | undefined, from: String(m.from) });
    return send(m);
  }) as typeof t.sendMail;
  return t;
}

const post = (path: string, body: unknown, cookie?: string) =>
  app.request(path, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "http://localhost:3000", ...(cookie ? { Cookie: cookie } : {}) },
    body: JSON.stringify(body),
  });

beforeEach(() => {
  sent = [];
  useMailTransport(recordingTransport());
});
afterEach(() => useMailTransport(null));

describe("email, when the server has it set up", () => {
  it("tells the app that email works", async () => {
    const res = await app.request("/api/public/sign-in-options");
    expect(await res.json()).toMatchObject({ email: true });
  });

  it("emails a household invitation with the link to accept it", async () => {
    const robin = await signUp("Robin");
    const home = await household([[robin, "owner"]]);
    const res = await robin.request("/api/auth/organization/invite-member", {
      method: "POST",
      body: { email: "sam@example.test", role: "child", organizationId: home },
    });
    expect(res.status).toBe(200);
    const invite = (await res.json()) as { id: string };
    expect(sent).toHaveLength(1);
    const [mail] = sent;
    expect(mail!.to).toBe("sam@example.test");
    expect(mail!.subject).toBe("Robin invited you to Test home on Homefarer");
    expect(mail!.text).toContain(`http://localhost:3000/invite/${invite.id}`);
    expect(mail!.text).toContain("as a child");
    // Plain text only: nothing to load from elsewhere when it's opened.
    expect(mail!.html).toBeUndefined();
    expect(mail!.from).toBe("Homefarer <no-reply@localhost>");
  });

  it("still creates the invite when the email can't be sent", async () => {
    useMailTransport(nodemailer.createTransport({ host: "127.0.0.1", port: 1, connectionTimeout: 500 }));
    const robin = await signUp("Robin-down");
    const home = await household([[robin, "owner"]]);
    const res = await robin.request("/api/auth/organization/invite-member", {
      method: "POST",
      body: { email: "sam2@example.test", role: "adult", organizationId: home },
    });
    expect(res.status).toBe(200);
  });

  it("resets a forgotten password through the emailed link, and signs out other sessions", async () => {
    const robin = await signUp("Forgetful");
    const res = await post("/api/auth/request-password-reset", { email: robin.email, redirectTo: "http://localhost:3000/reset-password" });
    expect(res.status).toBe(200);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.to).toBe(robin.email.toLowerCase());
    const link = sent[0]!.text.match(/http\S+reset-password\/\S+/)?.[0];
    expect(link).toBeDefined();

    // Opening the link sends the person to the app's page with the token.
    const open = await app.request(link!.replace("http://localhost:3000", ""));
    expect(open.status).toBe(302);
    const target = new URL(open.headers.get("location")!);
    expect(target.pathname).toBe("/reset-password");
    const token = target.searchParams.get("token")!;

    const reset = await post("/api/auth/reset-password", { token, newPassword: "a brand new passphrase" });
    expect(reset.status).toBe(200);
    // The old session no longer works.
    expect((await robin.request("/api/me")).status).toBe(401);
    // The token is single-use.
    expect((await post("/api/auth/reset-password", { token, newPassword: "another one entirely" })).status).toBe(400);
    const signIn = await post("/api/auth/sign-in/email", { email: robin.email, password: "a brand new passphrase" });
    expect(signIn.status).toBe(200);
  });

  it("answers the same for an unknown address and emails no one", async () => {
    const res = await post("/api/auth/request-password-reset", { email: "nobody-here@example.test", redirectTo: "http://localhost:3000/reset-password" });
    expect(res.status).toBe(200);
    expect(sent).toHaveLength(0);
  });

  it("keeps names people typed from adding lines to the subject", async () => {
    const eve = await signUp("eve");
    await eve.request("/api/auth/update-user", { method: "POST", body: { name: "Eve\r\nBcc: someone@example.test" } });
    const home = await household([[eve, "owner"]]);
    await eve.request("/api/auth/organization/invite-member", { method: "POST", body: { email: "x@example.test", role: "adult", organizationId: home } });
    expect(sent[0]!.subject).toBe("Eve Bcc: someone@example.test invited you to Test home on Homefarer");
  });
});

describe("email, when the server doesn't have it", () => {
  it("still creates invites, and says email is off", async () => {
    useMailTransport(null);
    const robin = await signUp("Robin-nomail");
    const home = await household([[robin, "owner"]]);
    const res = await robin.request("/api/auth/organization/invite-member", {
      method: "POST",
      body: { email: "sam3@example.test", role: "adult", organizationId: home },
    });
    expect(res.status).toBe(200);
    expect(sent).toHaveLength(0);
    expect(await (await app.request("/api/public/sign-in-options")).json()).toMatchObject({ email: false });
  });
});
