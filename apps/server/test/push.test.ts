import { createECDH, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { asUser, systemDb } from "../src/db/request";
import { pushSubscription } from "../src/db/schema";
import { pushSettled, usePushSender } from "../src/push";
import { household, signUp, type TestUser } from "./helpers";

type Sent = { endpoint: string; message: { title: string; body: string; url: string; tag?: string }; subject: string };
let sent: Sent[] = [];
let gone = new Set<string>();

beforeAll(() =>
  usePushSender(async (sub, payload, options) => {
    if (gone.has(sub.endpoint)) throw Object.assign(new Error("Gone"), { statusCode: 410 });
    sent.push({ endpoint: sub.endpoint, message: JSON.parse(payload), subject: options.vapidDetails!.subject });
    return { statusCode: 201 };
  }),
);
afterAll(() => usePushSender(null));
beforeEach(() => {
  sent = [];
  gone = new Set();
});

/** A browser-like subscription: a real P-256 public key and auth secret. */
function subscription(host = "fcm.googleapis.com") {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  return {
    endpoint: `https://${host}/fcm/send/${randomUUID()}`,
    keys: { p256dh: ecdh.getPublicKey().toString("base64url"), auth: randomUUID().slice(0, 16) },
    device: "Chrome on Mac",
  };
}

async function json<T>(res: Promise<Response>): Promise<T> {
  return (await (await res).json()) as T;
}

let alice: TestUser, bob: TestUser, kid: TestUser, outsider: TestUser;
beforeAll(async () => {
  [alice, bob, kid, outsider] = await Promise.all([signUp("Alice"), signUp("Bob"), signUp("Kid"), signUp("Eve")]);
  await household([[alice, "owner"], [bob, "adult"], [kid, "child"]]);
  await household([[outsider, "owner"]]);
});

describe("push notifications", () => {
  it("hands out the server's public key, the same one every time", async () => {
    const a = await json<{ publicKey: string }>(alice.request("/api/push/key"));
    const b = await json<{ publicKey: string }>(bob.request("/api/push/key"));
    expect(a.publicKey).toMatch(/^[A-Za-z0-9_-]{80,}$/);
    expect(b.publicKey).toBe(a.publicKey);
  });

  it("lets a person turn notifications on and off for a device, and see only their own devices", async () => {
    const sub = subscription();
    expect((await alice.request("/api/push/subscriptions", { method: "POST", body: sub })).status).toBe(201);
    // Subscribing again (the app does on every start) doesn't add a second row.
    expect((await alice.request("/api/push/subscriptions", { method: "POST", body: sub })).status).toBe(201);
    const mine = await json<{ id: string; device: string }[]>(alice.request("/api/push/subscriptions"));
    expect(mine).toHaveLength(1);
    expect(mine[0]!.device).toBe("Chrome on Mac");
    await expect(json(bob.request("/api/push/subscriptions"))).resolves.toEqual([]);
    // Bob can't remove Alice's device.
    expect((await bob.request(`/api/push/subscriptions/${mine[0]!.id}`, { method: "DELETE" })).status).toBe(404);
    expect((await alice.request("/api/push/subscriptions/remove", { method: "POST", body: { endpoint: sub.endpoint } })).status).toBe(204);
    await expect(json(alice.request("/api/push/subscriptions"))).resolves.toEqual([]);
  });

  it("only accepts real push services, so nobody can point the server at an address of their choosing", async () => {
    for (const endpoint of [
      "http://fcm.googleapis.com/fcm/send/x",
      "https://localhost/push",
      "https://169.254.169.254/latest",
      "https://fcm.googleapis.com.evil.test/x",
      "https://fcm.googleapis.com:8443/x",
      "https://user:pw@fcm.googleapis.com/x",
      "not a url",
    ]) {
      const res = await alice.request("/api/push/subscriptions", { method: "POST", body: { ...subscription(), endpoint } });
      expect(res.status, endpoint).toBe(400);
    }
    for (const host of ["updates.push.services.mozilla.com", "web.push.apple.com", "wns2-par02p.notify.windows.com"]) {
      expect((await alice.request("/api/push/subscriptions", { method: "POST", body: subscription(host) })).status, host).toBe(201);
    }
  });

  it("tells everyone else in the chat about a new message, without its text", async () => {
    const aliceSub = subscription();
    const bobSub = subscription();
    const kidSub = subscription();
    const eveSub = subscription();
    await alice.request("/api/push/subscriptions", { method: "POST", body: aliceSub });
    await bob.request("/api/push/subscriptions", { method: "POST", body: bobSub });
    await kid.request("/api/push/subscriptions", { method: "POST", body: kidSub });
    await outsider.request("/api/push/subscriptions", { method: "POST", body: eveSub });
    const [home] = await json<{ id: string; kind: string }[]>(alice.request("/api/chats"));
    expect(home!.kind).toBe("household");

    const res = await alice.request(`/api/chats/${home!.id}/messages`, { method: "POST", body: { id: randomUUID(), body: "The surprise party is on Friday" } });
    expect(res.status).toBe(201);
    await pushSettled();
    const to = sent.map((s) => s.endpoint).sort();
    expect(to).toEqual([bobSub.endpoint, kidSub.endpoint].sort());
    for (const s of sent) {
      expect(s.message).toEqual({ title: "Test home", body: "New message from Alice", url: `/chats/${home!.id}`, tag: `chat-${home!.id}` });
      expect(JSON.stringify(s.message)).not.toContain("surprise");
      expect(s.subject).toBe("mailto:no-reply@localhost");
    }
  });

  it("names the other person in a direct chat", async () => {
    const created = await json<{ id: string }>(alice.request("/api/chats", { method: "POST", body: { memberIds: [bob.id] } }));
    await alice.request("/api/push/subscriptions", { method: "POST", body: subscription() });
    const bobSub = subscription();
    await bob.request("/api/push/subscriptions", { method: "POST", body: bobSub });
    await bob.request(`/api/chats/${created.id}/messages`, { method: "POST", body: { id: randomUUID(), body: "hi" } });
    await pushSettled();
    const forAlice = sent.filter((s) => s.endpoint !== bobSub.endpoint);
    expect(forAlice.length).toBeGreaterThan(0);
    for (const s of forAlice) expect(s.message.title).toBe("Bob");
  });

  it("forgets a device once its push service says it's gone", async () => {
    const sub = subscription();
    await bob.request("/api/push/subscriptions", { method: "POST", body: sub });
    gone.add(sub.endpoint);
    await bob.request("/api/push/test", { method: "POST" });
    await pushSettled();
    const rows = await systemDb.select().from(pushSubscription).where(sql`${pushSubscription.endpoint} = ${sub.endpoint}`);
    expect(rows).toHaveLength(0);
  });

  it("moves a browser's subscription to whoever signs in on it next", async () => {
    const sub = subscription();
    await alice.request("/api/push/subscriptions", { method: "POST", body: sub });
    await bob.request("/api/push/subscriptions", { method: "POST", body: sub });
    const rows = await systemDb.select().from(pushSubscription).where(sql`${pushSubscription.endpoint} = ${sub.endpoint}`);
    expect(rows.map((r) => r.userId)).toEqual([bob.id]);
  });

  it("keeps the server's push key out of reach of the app's database role", async () => {
    await alice.request("/api/push/key");
    const failure = await asUser(alice.id, (tx) => tx.execute(sql`select value from server_key`)).then(
      () => "allowed",
      (e: Error & { cause?: Error }) => String(e.cause?.message ?? e.message),
    );
    expect(failure).toMatch(/permission denied/);
    // And row-level security hides other people's devices even without the route's checks.
    const seen = await asUser(outsider.id, (tx) => tx.select().from(pushSubscription));
    expect(seen.every((r) => r.userId === outsider.id)).toBe(true);
  });
});
