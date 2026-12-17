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
  lastTicked: { text: string; at: string; byShopper: boolean } | null;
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

  it("starts a trip in the household chat and tells the others", async () => {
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
    // No new chat per trip: it's the household chat, which everyone reads.
    expect(chat.kind).toBe("household");
    expect(chat.members.map((m) => m.userId).sort()).toEqual([robin.id, sam.id, alex.id].sort());
    const intro = chat.messages.find((m) => m.attachment?.type === "shopping_trip")!;
    // The intro names only lists everyone can see.
    expect(intro.body).toContain("Weekly shop");
    expect(intro.body).not.toContain("Robin's own");
    // Sam sees the trip, without Robin's private list.
    const seen = intro.attachment!.trip!;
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

  it("shows ticks on the trip's card instead of posting a message for each", async () => {
    const before = (await json<Thread>(alex.request(`/api/chats/${trip.chatId}`))).messages.length;
    expect((await tick(robin, weekly.id, weekly.items[0]!)).status).toBe(200);
    expect((await tick(sam, weekly.id, weekly.items[2]!)).status).toBe(200);
    // Replayed from an offline queue: nothing changes.
    await tick(sam, weekly.id, weekly.items[2]!);
    // Robin's private list stays off the card for everyone else.
    await tick(robin, secret.id, secret.items[0]!);

    let chat = await json<Thread>(alex.request(`/api/chats/${trip.chatId}`));
    expect(chat.messages.length).toBe(before);
    const card = chat.messages.find((m) => m.attachment?.type === "shopping_trip")!.attachment!.trip!;
    expect(card).toMatchObject({ done: 2, total: 3, lastTicked: { text: "Sourdough loaf", byShopper: false } });

    const item = await json<{ items: { id: string; checkedBy: string | null; checkedAt: string | null }[] }>(robin.request(`/api/lists/${weekly.id}`));
    expect(item.items.find((i) => i.id === weekly.items[2])).toMatchObject({ checkedBy: sam.id });

    await tick(sam, weekly.id, weekly.items[2]!, false);
    chat = await json<Thread>(alex.request(`/api/chats/${trip.chatId}`));
    expect(chat.messages.find((m) => m.attachment?.type === "shopping_trip")!.attachment!.trip).toMatchObject({
      done: 1,
      lastTicked: { text: "Lemons", byShopper: true },
    });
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
