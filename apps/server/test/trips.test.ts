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

  it("starts a trip in a chat of its own and tells the others", async () => {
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
    // A new chat for the trip, which everyone in the household reads.
    expect(chat.kind).toBe("trip");
    expect(chat.title).toBe("Robin's Shopping Trip");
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

  it("lists the trip's chat with the others while it's on", async () => {
    const list = await json<{ id: string; kind: string }[]>(alex.request("/api/chats"));
    expect(list.filter((c) => c.kind === "household")).toHaveLength(1);
    expect(list.find((c) => c.id === trip.chatId)).toMatchObject({ kind: "trip" });
  });

  it("lets the family ask for late additions, which the shopper adds or turns down", async () => {
    sent = [];
    // The shopper just adds things; asking is for everyone else.
    expect((await robin.request(`/api/trips/${trip.id}/requests`, { method: "POST", body: { text: "Milk" } })).status).toBe(400);
    expect((await outsider.request(`/api/trips/${trip.id}/requests`, { method: "POST", body: { text: "Milk" } })).status).toBe(404);

    const res = await alex.request(`/api/trips/${trip.id}/requests`, { method: "POST", body: { text: "Oat milk", quantity: 2, unit: "l" } });
    expect(res.status).toBe(201);
    const ask = (await res.json()) as { id: string; label: string; status: string; mine: boolean; toDecide: boolean };
    expect(ask).toMatchObject({ label: "2 l Oat milk", status: "open", mine: true, toDecide: false });
    const crisps = await json<{ id: string }>(sam.request(`/api/trips/${trip.id}/requests`, { method: "POST", body: { text: "Crisps" } }));
    const cake = await json<{ id: string }>(sam.request(`/api/trips/${trip.id}/requests`, { method: "POST", body: { text: "Cake" } }));

    // Only the shopper is told, whatever their trip notifications are set to.
    await pushSettled();
    expect(sent.map((s) => endpoints.get(s.endpoint))).toEqual([robin.id, robin.id, robin.id]);
    expect(sent[0]!.message).toMatchObject({ title: "Alex asks for 2 l Oat milk", url: `/shop/${trip.id}` });

    // A card in the trip's chat, and waiting on the shopper's list.
    const chat = await json<Thread>(sam.request(`/api/chats/${trip.chatId}`));
    const card = chat.messages.find((m) => m.attachment?.type === "trip_request" && m.attachment.id === ask.id)!;
    expect(card.body).toBe("Can you also get 2 l Oat milk?");
    expect((await json<Trip & { requests: { id: string; toDecide: boolean }[] }>(robin.request(`/api/trips/${trip.id}`))).requests).toMatchObject([
      { id: ask.id, toDecide: true },
      { id: crisps.id },
      { id: cake.id },
    ]);

    // Nothing is on the list until the shopper says so.
    const before = await json<{ items: { text: string }[] }>(sam.request(`/api/lists/${weekly.id}`));
    expect(before.items.map((i) => i.text)).not.toContain("Oat milk 2");
    expect((await sam.request(`/api/trips/${trip.id}/requests/${ask.id}/add`, { method: "POST" })).status).toBe(403);
    expect((await robin.request(`/api/trips/${trip.id}/requests/${ask.id}/withdraw`, { method: "POST" })).status).toBe(403);

    const added = await json<{ status: string }>(robin.request(`/api/trips/${trip.id}/requests/${ask.id}/add`, { method: "POST" }));
    expect(added.status).toBe("added");
    expect((await robin.request(`/api/trips/${trip.id}/requests/${ask.id}/decline`, { method: "POST" })).status).toBe(409);
    const after = await json<{ items: { text: string; quantity: number | null; unit: string | null; addedBy: string }[] }>(sam.request(`/api/lists/${weekly.id}`));
    // On the list everyone sees, as Alex's.
    expect(after.items.find((i) => i.text === "Oat milk" && i.quantity === 2)).toMatchObject({ unit: "l", addedBy: alex.id });

    expect((await json<{ status: string }>(robin.request(`/api/trips/${trip.id}/requests/${crisps.id}/decline`, { method: "POST" }))).status).toBe("declined");
    expect((await json<{ status: string }>(sam.request(`/api/trips/${trip.id}/requests/${cake.id}/withdraw`, { method: "POST" }))).status).toBe("withdrawn");
    expect((await json<{ requests: unknown[] }>(robin.request(`/api/trips/${trip.id}`))).requests).toEqual([]);
    // Undo the extra line, so the counts below stay as they were.
    const extra = after.items.find((i) => i.text === "Oat milk" && i.quantity === 2) as unknown as { id: string };
    expect((await robin.request(`/api/lists/${weekly.id}/items/${extra.id}`, { method: "DELETE" })).status).toBeLessThan(300);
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

    // The trip's chat is archived: off the list, read-only, and there to look up.
    const list = await json<{ id: string }[]>(alex.request("/api/chats"));
    expect(list.map((c) => c.id)).not.toContain(trip.chatId);
    expect((await alex.request(`/api/chats/${trip.chatId}/messages`, { method: "POST", body: { id: randomUUID(), body: "Wait!" } })).status).toBe(409);
    const archived = await json<{ id: string; title: string; archivedAt: string | null }[]>(alex.request("/api/chats/archived"));
    expect(archived.map((c) => c.id)).toEqual([trip.chatId]);
    expect(archived[0]!.archivedAt).not.toBeNull();
    // Found by words in its messages or its name; not by anything else.
    expect((await json<{ id: string }[]>(alex.request("/api/chats/archived?q=sourdough"))).map((c) => c.id)).toEqual([trip.chatId]);
    expect((await json<{ id: string }[]>(alex.request("/api/chats/archived?q=robin's%20shop"))).map((c) => c.id)).toEqual([trip.chatId]);
    expect(await json(alex.request("/api/chats/archived?q=pineapple"))).toEqual([]);
    expect(await json(alex.request("/api/chats/archived?q=%25"))).toEqual([]);
    expect(await json(outsider.request("/api/chats/archived"))).toEqual([]);

    // Ticks after the trip don't go to its chat.
    await tick(sam, weekly.id, weekly.items[1]!);
    const later = await json<Thread>(sam.request(`/api/chats/${trip.chatId}`));
    expect(later.messages.length).toBe(chat.messages.length);
  });

  it("starts a quiet trip without notifications, in a new chat", async () => {
    sent = [];
    const res = await sam.request("/api/trips", { method: "POST", body: { listIds: [weekly.id], announce: false } });
    expect(res.status).toBe(201);
    expect(((await res.clone().json()) as Trip).chatId).not.toBe(trip.chatId);
    await pushSettled();
    expect(sent).toEqual([]);
  });
});

describe("shopping for some days' meals", () => {
  it("counts only the picked days' meals, and everything that isn't from a meal", async () => {
    const [cook, partner] = await Promise.all([signUp("Kit"), signUp("Lou")]);
    const home = await household([[cook, "owner"], [partner, "adult"]]);
    const groceries = await json<{ id: string }>(
      cook.request("/api/lists", { method: "POST", body: { name: "Groceries", kind: "household", householdId: home, visibility: "household" } }),
    );
    const recipe = (title: string, name: string) =>
      json<{ id: string }>(
        cook.request("/api/recipes", {
          method: "POST",
          body: { title, servings: 2, ingredients: [{ quantity: 1, unit: null, name }], steps: ["Cook."], householdId: home, visibility: "household" },
        }),
      );
    const fish = await recipe("Fish", "salmon fillet");
    const stew = await recipe("Stew", "beef");
    const both = await recipe("Soup", "beef");
    await cook.request("/api/meal-plan", { method: "POST", body: { day: "2027-03-01", recipeId: fish.id } });
    await cook.request("/api/meal-plan", { method: "POST", body: { day: "2027-03-04", recipeId: stew.id } });
    await cook.request("/api/meal-plan", { method: "POST", body: { day: "2027-03-01", recipeId: both.id } });
    await partner.request(`/api/lists/${groceries.id}/items`, { method: "POST", body: { text: "milk" } });
    const items = (await json<{ items: { text: string; sources: { source: string; day: string | null }[] }[] }>(cook.request(`/api/lists/${groceries.id}`))).items;
    expect(items.map((i) => i.text).sort()).toEqual(["beef", "milk", "salmon fillet"]);

    // Monday's shop: salmon, the beef (Monday's soup needs it too) and the milk. Nothing is only for Thursday here.
    const monday = await json<Trip & { days: string[] }>(
      cook.request("/api/trips", { method: "POST", body: { listIds: [groceries.id], days: ["2027-03-01"] } }),
    );
    expect(monday.days).toEqual(["2027-03-01"]);
    expect(monday.total).toBe(3);
    await cook.request(`/api/trips/${monday.id}/finish`, { method: "POST" });

    // Thursday's shop: the beef and the milk, not Monday's salmon.
    const thursday = await json<Trip>(cook.request("/api/trips", { method: "POST", body: { listIds: [groceries.id], days: ["2027-03-04"] } }));
    expect(thursday.total).toBe(2);
    // The rest of the household sees the same count.
    expect((await json<Trip>(partner.request(`/api/trips/${thursday.id}`))).total).toBe(2);
    await cook.request(`/api/trips/${thursday.id}/finish`, { method: "POST" });

    // No days: every line, as before.
    const all = await json<Trip & { days: string[] | null }>(cook.request("/api/trips", { method: "POST", body: { listIds: [groceries.id] } }));
    expect(all.days).toBeNull();
    expect(all.total).toBe(3);
  });

  it("turns down days that aren't dates", async () => {
    const res = await robin.request("/api/trips", { method: "POST", body: { listIds: [randomUUID()], days: ["next tuesday"] } });
    expect(res.status).toBe(400);
  });
});
