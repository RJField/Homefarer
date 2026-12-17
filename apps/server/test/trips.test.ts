import { createECDH, randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { pushSettled, usePushSender } from "../src/push";
import { household, signUp, type TestUser } from "./helpers";

type Sent = { endpoint: string; message: { title: string; body: string; url: string; tag?: string } };
let sent: Sent[] = [];

beforeAll(() =>
  usePushSender(async (sub, payload) => {
    sent.push({ endpoint: sub.endpoint, message: JSON.parse(payload) });
    return { statusCode: 201 };
  }),
);
afterAll(() => usePushSender(null));
beforeEach(() => {
  sent = [];
});

function subscription() {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  return {
    endpoint: `https://fcm.googleapis.com/fcm/send/${randomUUID()}`,
    keys: { p256dh: ecdh.getPublicKey().toString("base64url"), auth: randomUUID().slice(0, 16) },
  };
}

async function json<T>(res: Promise<Response>): Promise<T> {
  return (await (await res).json()) as T;
}

type Trip = {
  id: string;
  chatId: string;
  shopper: { userId: string; name: string };
  lists: { id: string; name: string; total: number; done: number }[];
  otherLists: number;
  total: number;
  done: number;
  endedAt: string | null;
};
type Thread = {
  title: string;
  kind: string;
  members: { userId: string }[];
  unread: number;
  messages: { authorId: string | null; body: string; attachment: { type: string; id: string; visible: boolean; trip?: Trip } | null }[];
};

let robin: TestUser, sam: TestUser, alex: TestUser, outsider: TestUser;
let householdId: string;
const endpoints = new Map<string, string>();

async function list(owner: TestUser, name: string, visibility: "household" | "private", items: string[]) {
  const l = await json<{ id: string }>(
    owner.request("/api/lists", { method: "POST", body: { name, householdId: visibility === "private" ? null : householdId, visibility } }),
  );
  const ids: string[] = [];
  for (const text of items) ids.push((await json<{ id: string }>(owner.request(`/api/lists/${l.id}/items`, { method: "POST", body: { text } }))).id);
  return { id: l.id, items: ids };
}

const tick = (who: TestUser, listId: string, itemId: string, checked = true) =>
  who.request(`/api/lists/${listId}/items/${itemId}`, { method: "PATCH", body: { checked } });

beforeAll(async () => {
  [robin, sam, alex, outsider] = await Promise.all([signUp("Robin"), signUp("Sam"), signUp("Alex"), signUp("Eve")]);
  householdId = await household([[robin, "owner"], [sam, "adult"], [alex, "child"]]);
  await household([[outsider, "owner"]]);
  for (const u of [robin, sam, alex]) {
    const sub = subscription();
    endpoints.set(sub.endpoint, u.id);
    await u.request("/api/push/subscriptions", { method: "POST", body: sub });
  }
});

describe("shopping trips", () => {
  let weekly: { id: string; items: string[] };
  let secret: { id: string; items: string[] };
  let trip: Trip;

  it("starts a trip with a chat for the whole household and tells the others", async () => {
    weekly = await list(sam, "Weekly shop", "household", ["Lemons", "Oat milk", "Sourdough loaf"]);
    secret = await list(robin, "Robin's own", "private", ["Birthday card for Sam"]);
    // Sam turned trip notifications off; Alex didn't.
    expect((await sam.request("/api/push/settings", { method: "PUT", body: { shoppingTrips: false } })).status).toBe(200);
    expect(await json(sam.request("/api/push/settings"))).toEqual({ shoppingTrips: false });
    expect(await json(alex.request("/api/push/settings"))).toEqual({ shoppingTrips: true });

    const res = await robin.request("/api/trips", { method: "POST", body: { listIds: [weekly.id, secret.id] } });
    expect(res.status).toBe(201);
    trip = (await res.json()) as Trip;
    expect(trip.shopper.name).toBe("Robin");
    expect(trip.lists.map((l) => l.name)).toEqual(["Weekly shop", "Robin's own"]);
    expect(trip.total).toBe(4);

    await pushSettled();
    expect(sent.map((s) => endpoints.get(s.endpoint))).toEqual([alex.id]);
    expect(sent[0]!.message).toMatchObject({ title: "Robin is going shopping", url: `/chats/${trip.chatId}` });

    const chat = await json<Thread>(sam.request(`/api/chats/${trip.chatId}`));
    expect(chat.title).toBe("Robin is shopping");
    expect(chat.members.map((m) => m.userId).sort()).toEqual([robin.id, sam.id, alex.id].sort());
    // The intro names only lists everyone can see.
    expect(chat.messages[0]!.body).toContain("Weekly shop");
    expect(chat.messages[0]!.body).not.toContain("Robin's own");
    // Sam sees the trip, without Robin's private list.
    const seen = chat.messages[0]!.attachment!.trip!;
    expect(seen.lists.map((l) => l.name)).toEqual(["Weekly shop"]);
    expect(seen.otherLists).toBe(1);
  });

  it("shows the trip to the household only", async () => {
    expect((await json<Trip[]>(alex.request("/api/trips"))).map((t) => t.id)).toEqual([trip.id]);
    expect(await json<Trip[]>(outsider.request("/api/trips"))).toEqual([]);
    expect((await outsider.request(`/api/trips/${trip.id}`)).status).toBe(404);
    expect((await outsider.request(`/api/chats/${trip.chatId}`)).status).toBe(404);
  });

  it("carries on with the trip going instead of starting a second", async () => {
    const again = await robin.request("/api/trips", { method: "POST", body: { listIds: [weekly.id] } });
    expect(again.status).toBe(200);
    expect(((await again.json()) as Trip).id).toBe(trip.id);
  });

  it("won't shop for lists the shopper can't see, and doesn't say they exist", async () => {
    const res = await sam.request("/api/trips", { method: "POST", body: { listIds: [secret.id] } });
    expect(res.status).toBe(404);
  });

  it("posts each tick on a shared list in the chat, from whoever ticked it, and takes it back on untick", async () => {
    expect((await tick(robin, weekly.id, weekly.items[0]!)).status).toBe(200);
    expect((await tick(sam, weekly.id, weekly.items[2]!)).status).toBe(200);
    // Replayed from an offline queue: still one post.
    await tick(sam, weekly.id, weekly.items[2]!);
    // Robin's private list stays off the chat.
    await tick(robin, secret.id, secret.items[0]!);

    let chat = await json<Thread>(alex.request(`/api/chats/${trip.chatId}`));
    const ticks = chat.messages.filter((m) => m.attachment?.type === "shopping_tick");
    expect(ticks.map((m) => [m.authorId, m.body])).toEqual([
      [robin.id, "✓ Lemons · Weekly shop"],
      [sam.id, "✓ Sourdough loaf · Weekly shop"],
    ]);
    // Ticks don't count as unread; the intro does.
    expect(chat.unread).toBe(1);

    const item = await json<{ items: { id: string; checkedBy: string | null; checkedAt: string | null }[] }>(robin.request(`/api/lists/${weekly.id}`));
    expect(item.items.find((i) => i.id === weekly.items[2])).toMatchObject({ checkedBy: sam.id });

    await tick(sam, weekly.id, weekly.items[2]!, false);
    chat = await json<Thread>(alex.request(`/api/chats/${trip.chatId}`));
    expect(chat.messages.filter((m) => m.attachment?.type === "shopping_tick").map((m) => m.body)).toEqual(["✓ Lemons · Weekly shop"]);
    const after = await json<{ items: { id: string; checkedBy: string | null }[] }>(robin.request(`/api/lists/${weekly.id}`));
    expect(after.items.find((i) => i.id === weekly.items[2])!.checkedBy).toBeNull();
  });

  it("lets only the shopper finish, and says what's still to get", async () => {
    expect((await sam.request(`/api/trips/${trip.id}/finish`, { method: "POST" })).status).toBe(403);
    sent = [];
    const done = await json<Trip>(robin.request(`/api/trips/${trip.id}/finish`, { method: "POST" }));
    expect(done.endedAt).not.toBeNull();
    expect(done).toMatchObject({ done: 2, total: 4 });

    const chat = await json<Thread>(sam.request(`/api/chats/${trip.chatId}`));
    expect(chat.title).toBe("Robin's shop");
    const last = chat.messages.at(-1)!.body;
    expect(last).toBe("Done shopping: got 2 of 4. Still to get: Oat milk and Sourdough loaf.");
    expect(last).not.toContain("Birthday");

    await pushSettled();
    expect(sent.map((s) => endpoints.get(s.endpoint))).toEqual([alex.id]);
    expect(sent[0]!.message).toMatchObject({ title: "Robin is done shopping", tag: `trip-${trip.id}` });
    expect(await json<Trip[]>(alex.request("/api/trips"))).toEqual([]);

    // Ticks after the trip don't go to its chat.
    await tick(sam, weekly.id, weekly.items[1]!);
    const later = await json<Thread>(sam.request(`/api/chats/${trip.chatId}`));
    expect(later.messages.length).toBe(chat.messages.length);
  });

  it("starts a quiet trip without notifications", async () => {
    sent = [];
    const res = await sam.request("/api/trips", { method: "POST", body: { listIds: [weekly.id], announce: false } });
    expect(res.status).toBe(201);
    await pushSettled();
    expect(sent).toEqual([]);
  });
});
