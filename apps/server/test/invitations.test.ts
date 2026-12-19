import type { InvitationPreview, WaitingInvitations } from "@homefarer/shared";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { app } from "../src/app";
import { db } from "../src/db";
import { invitation, user } from "../src/db/schema";
import { maskEmail } from "../src/routes/invitations";
import { household, signUp, type TestUser } from "./helpers";

let owner: TestUser, home: string;

async function invite(email: string, role = "child"): Promise<string> {
  const res = await owner.request("/api/auth/organization/invite-member", {
    method: "POST",
    body: { email, role, organizationId: home },
  });
  expect(res.status).toBe(200);
  return ((await res.json()) as { id: string }).id;
}

beforeAll(async () => {
  owner = await signUp("Invite-preview-owner");
  home = await household([[owner, "owner"]]);
});

describe("an invite link, before signing in", () => {
  it("says which household, who invited and as what, with the address masked", async () => {
    const id = await invite(`sam-${crypto.randomUUID()}@example.test`);
    const res = await app.request(`/api/public/invitations/${id}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const preview = (await res.json()) as InvitationPreview;
    expect(preview).toEqual({
      householdName: "Test home",
      inviterName: "Invite-preview-owner",
      role: "child",
      emailHint: "s•••@example.test",
      status: "pending",
    });
  });

  it("says when an invite has run out or been used", async () => {
    const old = await invite(`old-${crypto.randomUUID()}@example.test`);
    await db.update(invitation).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(invitation.id, old));
    expect(((await (await app.request(`/api/public/invitations/${old}`)).json()) as InvitationPreview).status).toBe("expired");

    const used = await invite(`used-${crypto.randomUUID()}@example.test`);
    await db.update(invitation).set({ status: "canceled" }).where(eq(invitation.id, used));
    expect(((await (await app.request(`/api/public/invitations/${used}`)).json()) as InvitationPreview).status).toBe("used");
  });

  it("knows nothing about an id that isn't an invite", async () => {
    expect((await app.request("/api/public/invitations/not-a-real-invite")).status).toBe(404);
  });

  it("masks addresses down to their first letter and domain", () => {
    expect(maskEmail("robin@example.com")).toBe("r•••@example.com");
    expect(maskEmail("nonsense")).toBe("•••");
  });
});

describe("invites waiting for you", () => {
  it("lists nothing for an address nobody has verified, even when there is an invite", async () => {
    const someone = await signUp("Unverified-invitee");
    await invite(someone.email, "adult");
    const res = await someone.request("/api/me/invitations");
    expect((await res.json()) as WaitingInvitations).toEqual({ emailVerified: false, invitations: [] });
  });

  it("lists pending invites for a verified address, in any case, and not households you're in", async () => {
    const someone = await signUp("Verified-invitee");
    await db.update(user).set({ emailVerified: true }).where(eq(user.id, someone.id));
    const id = await invite(someone.email.toUpperCase(), "adult");
    // An older invite that ran out stays off the list.
    await db.insert(invitation).values({
      id: crypto.randomUUID(), organizationId: home, email: someone.email, role: "adult", status: "pending",
      expiresAt: new Date(Date.now() - 1000), inviterId: owner.id,
    });

    const res = await someone.request("/api/me/invitations");
    const body = (await res.json()) as WaitingInvitations;
    expect(body.emailVerified).toBe(true);
    expect(body.invitations.map((i) => i.id)).toEqual([id]);
    expect(body.invitations[0]).toMatchObject({ householdName: "Test home", inviterName: "Invite-preview-owner", role: "adult" });

    const accepted = await someone.request("/api/auth/organization/accept-invitation", { method: "POST", body: { invitationId: id } });
    expect(accepted.status).toBe(200);
    expect(((await (await someone.request("/api/me/invitations")).json()) as WaitingInvitations).invitations).toEqual([]);
  });

  it("needs you to be signed in", async () => {
    expect((await app.request("/api/me/invitations")).status).toBe(401);
  });
});
