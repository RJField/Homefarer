import { createPublicKey, generateKeyPairSync, verify } from "node:crypto";
import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { app } from "../src/app";
import { appleClientSecret } from "../src/auth-providers/apple";
import { asUser } from "../src/db/request";
import { signUp } from "./helpers";

describe("ways to sign in", () => {
  it("tells the sign-in screen what this server offers, without signing in", async () => {
    // Someone has an account, whichever test file ran first.
    await signUp("options-robin");
    const res = await app.request("/api/public/sign-in-options");
    expect(res.status).toBe(200);
    // The test server has no Google or Apple set up.
    // Tests run with SIGN_UPS=open.
    expect(await res.json()).toEqual({
      password: true, passkey: true, google: false, apple: false, email: false, sourceUrl: "https://github.com/RJField/Homefarer",
      version: expect.stringMatching(/^\d+\.\d+\.\d+-dev$/), publicUrl: "http://localhost:3000", signUps: "open", firstAccount: false,
      // Off unless ANALYTICS=on, so the app sends no screen views.
      visitorAnalytics: false, analyticsMode: "off",
    });
  });

  it("tells a phone app it found a Homefarer, without signing in", async () => {
    const res = await app.request("/api/public/server-info");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ app: "homefarer", version: expect.stringMatching(/^\d+\.\d+\.\d+-dev$/), publicUrl: "http://localhost:3000" });
  });

  it("offers a signed-in person to add a passkey for this server's address", async () => {
    const robin = await signUp("passkey-robin");
    const res = await robin.request("/api/auth/passkey/generate-register-options");
    expect(res.status).toBe(200);
    const options = (await res.json()) as { rp: { id: string; name: string }; challenge: string; user: { name: string } };
    expect(options.rp).toEqual({ id: "localhost", name: "Homefarer" });
    expect(options.challenge.length).toBeGreaterThan(20);
    expect(options.user.name).toMatch(/passkey-robin/);
    await expect(json(robin.request("/api/auth/passkey/list-user-passkeys"))).resolves.toEqual([]);
  });

  it("doesn't start adding a passkey for someone who isn't signed in", async () => {
    const res = await app.request("/api/auth/passkey/generate-register-options");
    expect(res.status).toBe(401);
  });

  it("keeps passkeys out of reach of the app's database role", async () => {
    const robin = await signUp("passkey-rls");
    const failure = await asUser(robin.id, (tx) => tx.execute(sql`select public_key from passkey`)).then(
      () => "allowed",
      (e: Error & { cause?: Error }) => String(e.cause?.message ?? e.message),
    );
    expect(failure).toMatch(/permission denied/);
  });
});

describe("Sign in with Apple's client secret", () => {
  it("is an ES256 JWT for Apple, signed with the team's key, valid for 150 days", () => {
    const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
    const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
    const now = new Date("2027-01-01T00:00:00Z");
    // Written on one line with \n, as in a .env file.
    const jwt = appleClientSecret({ teamId: "TEAM123", keyId: "KEY456", clientId: "app.homefarer.web", privateKey: pem.replace(/\n/g, "\\n"), now });
    const [h, p, s] = jwt.split(".");
    expect(JSON.parse(Buffer.from(h!, "base64url").toString())).toEqual({ alg: "ES256", kid: "KEY456" });
    const claims = JSON.parse(Buffer.from(p!, "base64url").toString());
    expect(claims).toEqual({
      iss: "TEAM123", sub: "app.homefarer.web", aud: "https://appleid.apple.com",
      iat: now.getTime() / 1000, exp: now.getTime() / 1000 + 150 * 86400,
    });
    const ok = verify("sha256", Buffer.from(`${h}.${p}`), { key: createPublicKey(publicKey.export({ type: "spki", format: "pem" })), dsaEncoding: "ieee-p1363" }, Buffer.from(s!, "base64url"));
    expect(ok).toBe(true);
  });
});

async function json<T>(res: Promise<Response>): Promise<T> {
  return (await (await res).json()) as T;
}
