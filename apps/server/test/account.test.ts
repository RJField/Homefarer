import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { analyticsConfig, flushVisits, personKey } from "../src/analytics/visitors";
import { app } from "../src/app";
import { db } from "../src/db";
import {
  analyticsEvent, chat, chatMessage, member, organization, session, shoppingList, user,
} from "../src/db/schema";
import { household, signUp, type TestUser } from "./helpers";

const PASSWORD = "correct horse battery";

const deleteAccount = (who: TestUser, body: unknown) => who.request("/api/me", { method: "DELETE", body });
const confirm = (who: TestUser) => ({ email: who.email, password: PASSWORD });
const gone = async (who: TestUser) => (await db.select().from(user).where(eq(user.id, who.id))).length === 0;

async function newList(who: TestUser, name: string, householdId: string | null, visibility: "private" | "household") {
  const [row] = await db.insert(shoppingList).values({ name, ownerId: who.id, householdId, visibility }).returning();
  return row!;
}

describe("downloading your data", () => {
  let robin: TestUser;
  beforeAll(async () => {
    robin = await signUp("Export");
    await newList(robin, "Robin's own", null, "private");
  });

  it("gives everything that's yours as a JSON file", async () => {
    const res = await robin.request("/api/me/export");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-disposition")).toMatch(/^attachment; filename="homefarer-my-data-\d{4}-\d{2}-\d{2}\.json"$/);
    const data = (await res.json()) as Record<string, any>;
    expect(data.format).toBe("homefarer-export/1");
    expect(data.account.email).toBe(robin.email.toLowerCase());
    expect(data.shoppingLists.map((l: { name: string }) => l.name)).toContain("Robin's own");
    expect(data.signInMethods).toHaveLength(1);
    expect(data.signInMethods[0].providerId).toBe("credential");
  });

  it("leaves out secrets: password hash, session tokens, OAuth tokens", async () => {
    const text = await (await robin.request("/api/me/export")).text();
    const data = JSON.parse(text) as Record<string, any>;
    expect(data.signInMethods[0]).not.toHaveProperty("password");
    expect(data.signInMethods[0]).not.toHaveProperty("accessToken");
    expect(data.sessions[0]).not.toHaveProperty("token");
    const [token] = await db.select({ token: session.token }).from(session).where(eq(session.userId, robin.id));
    expect(text).not.toContain(token!.token);
    expect(text).not.toContain("$"); // no scrypt hash anywhere
  });

  it("holds only your own things", async () => {
    const other = await signUp("Export-other");
    await newList(other, "Not Robin's", null, "private");
    const text = await (await robin.request("/api/me/export")).text();
    expect(text).not.toContain("Not Robin's");
    expect(text).not.toContain(other.email.toLowerCase());
  });

  it("needs a signed-in person", async () => {
    expect((await app.request("/api/me/export")).status).toBe(401);
  });
});

describe("deleting your account", () => {
  it("asks for your email address and password first", async () => {
    const sam = await signUp("Delete-confirm");
    expect((await deleteAccount(sam, {})).status).toBe(400);
    expect((await deleteAccount(sam, { email: "someone@else.test", password: PASSWORD })).status).toBe(400);
    expect((await deleteAccount(sam, { email: sam.email })).status).toBe(400);
    const wrong = await deleteAccount(sam, { email: sam.email, password: "not it" });
    expect(wrong.status).toBe(400);
    expect(((await wrong.json()) as { error: string }).error).toBe("That password isn't right");
    expect(await gone(sam)).toBe(false);
  });

  it("refuses a request from another website", async () => {
    const sam = await signUp("Delete-csrf");
    const res = await app.request("/api/me", {
      method: "DELETE",
      headers: { Cookie: sam.cookie, "Content-Type": "text/plain", Origin: "https://evil.example" },
      body: JSON.stringify(confirm(sam)),
    });
    expect(res.status).toBe(403);
    expect(await gone(sam)).toBe(false);
  });

  it("deletes a person on their own, and they can't sign in again", async () => {
    const sam = await signUp("Delete-alone");
    const list = await newList(sam, "Private", null, "private");
    const res = await deleteAccount(sam, { email: sam.email.toUpperCase(), password: PASSWORD });
    expect(res.status).toBe(204);
    expect(await gone(sam)).toBe(true);
    expect(await db.select().from(shoppingList).where(eq(shoppingList.id, list.id))).toHaveLength(0);
    expect((await sam.request("/api/me")).status).toBe(401);
    const signIn = await app.request("/api/auth/sign-in/email", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:3000" },
      body: JSON.stringify({ email: sam.email, password: PASSWORD }),
    });
    expect(signIn.status).toBe(401);
  });

  it("leaves what a member shared with the family, owned by the owner, and takes the rest", async () => {
    const [owner, adult] = await Promise.all([signUp("Del-owner"), signUp("Del-adult")]);
    const home = await household([[owner, "owner"], [adult, "adult"]]);
    const shared = await newList(adult, "Family groceries", home, "household");
    const own = await newList(adult, "Adult's secret", home, "private");
    const [room] = await db.insert(chat).values({ householdId: home, kind: "household", createdBy: owner.id }).returning();
    await db.insert(chatMessage).values([
      { id: randomUUID(), chatId: room!.id, authorId: adult.id, body: "from the adult" },
      { id: randomUUID(), chatId: room!.id, authorId: owner.id, body: "from the owner" },
    ]);

    expect((await deleteAccount(adult, confirm(adult))).status).toBe(204);
    expect(await gone(adult)).toBe(true);
    const [kept] = await db.select().from(shoppingList).where(eq(shoppingList.id, shared.id));
    expect(kept?.ownerId).toBe(owner.id);
    expect(await db.select().from(shoppingList).where(eq(shoppingList.id, own.id))).toHaveLength(0);
    const messages = await db.select({ body: chatMessage.body }).from(chatMessage).where(eq(chatMessage.chatId, room!.id));
    expect(messages.map((m) => m.body)).toEqual(["from the owner"]);
    expect(await db.select().from(member).where(eq(member.organizationId, home))).toHaveLength(1);
  });

  it("hands an owner's household on to the adult who joined first", async () => {
    const [owner, adult, kid] = await Promise.all([signUp("Hand-owner"), signUp("Hand-adult"), signUp("Hand-kid")]);
    const home = await household([[owner, "owner"], [kid, "child"], [adult, "adult"]]);
    const shared = await newList(owner, "Weekly shop", home, "household");

    expect((await deleteAccount(owner, confirm(owner))).status).toBe(204);
    const people = await db.select({ userId: member.userId, role: member.role }).from(member).where(eq(member.organizationId, home));
    expect(people).toHaveLength(2);
    expect(people.find((p) => p.userId === adult.id)?.role).toBe("owner");
    expect(people.find((p) => p.userId === kid.id)?.role).toBe("child");
    expect((await db.select().from(shoppingList).where(eq(shoppingList.id, shared.id)))[0]?.ownerId).toBe(adult.id);
  });

  it("closes a household nobody else is in", async () => {
    const owner = await signUp("Close-owner");
    const home = await household([[owner, "owner"]]);
    await newList(owner, "Shared with nobody", home, "household");
    expect((await deleteAccount(owner, confirm(owner))).status).toBe(204);
    expect(await db.select().from(organization).where(eq(organization.id, home))).toHaveLength(0);
  });

  it("won't leave children in a household with no adult", async () => {
    const [owner, kid] = await Promise.all([signUp("Kids-owner"), signUp("Kids-kid")]);
    const home = await household([[owner, "owner"], [kid, "child"]]);
    const res = await deleteAccount(owner, confirm(owner));
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: string }).error).toMatch(/children/);
    expect(await gone(owner)).toBe(false);
    expect(await db.select().from(member).where(eq(member.organizationId, home))).toHaveLength(2);
  });
});

describe("analytics after an account is deleted", () => {
  const saved = { ...analyticsConfig };
  beforeAll(() => {
    Object.assign(analyticsConfig, { mode: "detailed" });
  });
  afterAll(async () => {
    Object.assign(analyticsConfig, saved);
    await db.delete(analyticsEvent);
  });

  it("deletes the person's detailed rows, with their device and IP address, and keeps everyone else's", async () => {
    const [leaving, staying] = await Promise.all([signUp("Analytics-leaving"), signUp("Analytics-staying")]);
    const sitting = `s-${randomUUID()}`;
    const row = (over: Partial<typeof analyticsEvent.$inferInsert>) => ({
      kind: "page" as const, path: "/lists", visitor: "device-1", ip: "203.0.113.9", userAgent: "Phone", ...over,
    });
    await db.insert(analyticsEvent).values([
      row({ userId: leaving.id, session: sitting, person: personKey(leaving.id) }),
      // Before they signed in, in the same sitting.
      row({ userId: null, session: sitting }),
      // The anonymous mode's rows carry only the person key.
      row({ userId: null, person: personKey(leaving.id), ip: null, visitor: "hash" }),
      row({ userId: staying.id, session: `s-${randomUUID()}`, person: personKey(staying.id), visitor: "device-2" }),
    ]);

    expect((await deleteAccount(leaving, confirm(leaving))).status).toBe(204);
    await flushVisits();
    const left = await db.select().from(analyticsEvent);
    expect(left.filter((r) => r.userId === leaving.id || r.person === personKey(leaving.id) || r.session === sitting)).toEqual([]);
    expect(left.some((r) => r.userId === staying.id)).toBe(true);
  });

  it("goes with the account however it's deleted", async () => {
    const someone = await signUp("Analytics-cascade");
    await db.insert(analyticsEvent).values({ kind: "api", path: "GET /api/me", visitor: "v", userId: someone.id, ip: "198.51.100.1" });
    await db.delete(user).where(eq(user.id, someone.id));
    expect(await db.select().from(analyticsEvent).where(inArray(analyticsEvent.ip, ["198.51.100.1"]))).toEqual([]);
  });
});

describe("Better Auth routes the app doesn't use", () => {
  let robin: TestUser;
  let home: string;
  beforeAll(async () => {
    robin = await signUp("Allowlist");
    home = await household([[robin, "owner"]]);
  });

  it("answer 404", async () => {
    for (const path of [
      "/api/auth/delete-user",
      "/api/auth/organization/update-member-role",
      "/api/auth/organization/delete",
      "/api/auth/organization/leave",
      "/api/auth/organization/remove-member",
      "/api/auth/organization/set-active",
      "/api/auth/change-email",
      "/api/auth/revoke-sessions",
      "/api/auth/organization/delete/",
      "/api/auth//organization/delete",
    ]) {
      const res = await robin.request(path, { method: "POST", body: { organizationId: home, callbackURL: "/" } });
      expect(res.status, path).toBe(404);
    }
    for (const path of ["/api/auth/list-sessions", "/api/auth/organization/list-members", "/api/auth/account-info"]) {
      expect((await robin.request(path)).status, path).toBe(404);
    }
    expect(await gone(robin)).toBe(false);
    expect(await db.select().from(organization).where(eq(organization.id, home))).toHaveLength(1);
  });

  it("leave the ones the app calls working", async () => {
    expect((await robin.request("/api/auth/get-session")).status).toBe(200);
    expect((await robin.request("/api/auth/passkey/list-user-passkeys")).status).toBe(200);
    expect((await robin.request("/api/auth/list-accounts")).status).toBe(200);
    expect((await robin.request("/api/auth/update-user", { method: "POST", body: { name: "Robin F" } })).status).toBe(200);
    const invite = await robin.request("/api/auth/organization/invite-member", {
      method: "POST",
      body: { email: `new-${randomUUID()}@example.test`, role: "adult", organizationId: home },
    });
    expect(invite.status).toBe(200);
  });
});
