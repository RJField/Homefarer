import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app } from "../src/app";
import { env } from "../src/env";
import { household, signUp, type TestUser } from "./helpers";

const join = (email: string) =>
  app.request("/api/auth/sign-up/email", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "http://localhost:3000" },
    body: JSON.stringify({ name: "Someone", email, password: "correct horse battery" }),
  });

let owner: TestUser, home: string;

beforeAll(async () => {
  owner = await signUp("Invite-owner");
  home = await household([[owner, "owner"]]);
  env.SIGN_UPS = "invite";
});
afterAll(() => {
  env.SIGN_UPS = "open";
});

describe("invite-only sign-ups", () => {
  it("turns away a stranger, with a message that says why", async () => {
    const res = await join(`stranger-${crypto.randomUUID()}@example.test`);
    expect(res.status).toBe(403);
    expect(((await res.json()) as { message: string }).message).toMatch(/invite-only/);
  });

  it("lets in someone a household invited, by the invited address in any case", async () => {
    const email = `Invited-${crypto.randomUUID()}@Example.test`;
    const invited = await owner.request("/api/auth/organization/invite-member", {
      method: "POST",
      body: { email, role: "adult", organizationId: home },
    });
    expect(invited.status).toBe(200);
    expect((await join(email.toLowerCase())).status).toBe(200);
  });

  it("lets anyone in when the server is open", async () => {
    env.SIGN_UPS = "open";
    try {
      expect((await join(`open-${crypto.randomUUID()}@example.test`)).status).toBe(200);
    } finally {
      env.SIGN_UPS = "invite";
    }
  });
});
