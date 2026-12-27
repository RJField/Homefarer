import { randomUUID } from "node:crypto";
import { formatAmount, forTripDays, startShoppingTripSchema, tripRequestSchema } from "@homefarer/shared";
import { and, asc, desc, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";

import { loadAccess, viewersOf } from "../access";
import type { AppEnv } from "../app";
import type { Db } from "../db";
import { chat, chatMessage, chatRead, listItem, member, shoppingList, shoppingTrip, tripRequest, user } from "../db/schema";
import { addTyped } from "../lists/add-ingredients";
import { itemOrder } from "../lists/order";
import { notify } from "../live";
import { pushTo } from "../push";
import { tellChat } from "./chats";
import { itemSources } from "./lists";

/**
 * "I'm going shopping": the shopper picks lists and gets them as one list to
 * tick off. Each trip gets a chat of its own with the whole household, with
 * one card that shows who is shopping, how far along they are and the last
 * thing in the basket, so nobody asks "did you get the milk?". The family can
 * ask for late additions there, which the shopper adds or says no to.
 * Finishing the trip archives its chat. Starting and finishing can notify the
 * household.
 *
 * Privacy: everyone in the household reads a trip's chat, so the card counts
 * and names only items on lists the viewer can open. Ticks on the shopper's
 * private lists, or lists shared with picked people, stay off it.
 */

type Viewer = AppEnv["Variables"]["viewer"];
type Trip = typeof shoppingTrip.$inferSelect;
type Request = typeof tripRequest.$inferSelect;
type ListRow = typeof shoppingList.$inferSelect;

async function load(db: Db, id: string): Promise<Trip | undefined> {
  if (!z.uuid().safeParse(id).success) return undefined;
  // Row-level security already limits this to the person's households.
  return db.query.shoppingTrip.findFirst({ where: eq(shoppingTrip.id, id) });
}

/** The trip's lists this viewer may open. */
async function visibleLists(db: Db, viewer: Viewer, trip: Trip): Promise<ListRow[]> {
  if (trip.listIds.length === 0) return [];
  const rows = await db.select().from(shoppingList).where(inArray(shoppingList.id, trip.listIds));
  const ok: ListRow[] = [];
  for (const l of rows) if ((await loadAccess(db, viewer, "shopping_list", l)).view) ok.push(l);
  // In the order the shopper picked them.
  return ok.sort((a, b) => trip.listIds.indexOf(a.id) - trip.listIds.indexOf(b.id));
}

async function loadRequest(db: Db, id: string): Promise<Request | undefined> {
  if (!z.uuid().safeParse(id).success) return undefined;
  return db.query.tripRequest.findFirst({ where: eq(tripRequest.id, id) });
}

/** "2 l oat milk" */
function requestLabel(r: Pick<Request, "text" | "quantity" | "unit">): string {
  return [formatAmount(r.quantity, r.unit), r.text].filter(Boolean).join(" ");
}

/** A late addition as the chat and the shopper's list show it. */
export async function requestView(db: Db, viewer: Viewer, id: string, known?: Trip) {
  const r = await loadRequest(db, id);
  if (!r || !viewer.memberships.has(r.householdId)) return null;
  const trip = known ?? (await load(db, r.tripId));
  if (!trip) return null;
  const people = await db.select({ id: user.id, name: user.name }).from(user).where(inArray(user.id, [r.requestedBy, trip.shopperId]));
  const nameOf = (id: string) => people.find((p) => p.id === id)?.name ?? "Former member";
  return {
    id: r.id,
    tripId: trip.id,
    text: r.text,
    quantity: r.quantity,
    unit: r.unit,
    label: requestLabel(r),
    status: r.status,
    requestedBy: { id: r.requestedBy, name: nameOf(r.requestedBy) },
    shopper: { id: trip.shopperId, name: nameOf(trip.shopperId) },
    /** The viewer asked for it, so they can take it back. */
    mine: r.requestedBy === viewer.userId,
    /** The viewer is the shopper, so they decide. */
    toDecide: trip.shopperId === viewer.userId,
    tripOver: trip.endedAt !== null,
    createdAt: r.createdAt,
    decidedAt: r.decidedAt,
  };
}

/** Lines and ticks per list, counting only the lines for the trip's days, as the shopper's list shows them. */
async function dayCounts(db: Db, viewer: Viewer, lists: ListRow[], days: string[]) {
  const items = await db.select().from(listItem).where(inArray(listItem.listId, lists.map((l) => l.id)));
  const sources = await itemSources(db, viewer, items);
  const byList = new Map<string, { listId: string; total: number; done: number }>();
  for (const i of items) {
    if (!forTripDays(sources.get(i.id), days)) continue;
    const c = byList.get(i.listId) ?? { listId: i.listId, total: 0, done: 0 };
    c.total += 1;
    if (i.checked) c.done += 1;
    byList.set(i.listId, c);
  }
  return [...byList.values()];
}

/** A trip as this viewer sees it: who, which lists they can open, and how far along. */
export async function tripView(db: Db, viewer: Viewer, id: string) {
  const trip = await load(db, id);
  if (!trip || !viewer.memberships.has(trip.householdId)) return null;
  const shopper = await db.query.user.findFirst({ where: eq(user.id, trip.shopperId), columns: { id: true, name: true } });
  const lists = await visibleLists(db, viewer, trip);
  const counts = !lists.length
    ? []
    : trip.days
      ? await dayCounts(db, viewer, lists, trip.days)
      : await db
          .select({
            listId: listItem.listId,
            total: sql<number>`count(*)::int`,
            done: sql<number>`count(*) filter (where ${listItem.checked})::int`,
          })
          .from(listItem)
          .where(inArray(listItem.listId, lists.map((l) => l.id)))
          .groupBy(listItem.listId);
  const byList = new Map(counts.map((c) => [c.listId, c]));
  // The last thing in the basket on this trip, for the card in the chat.
  const [last] = lists.length
    ? await db
        .select({ text: listItem.text, at: listItem.checkedAt, by: listItem.checkedBy })
        .from(listItem)
        .where(and(inArray(listItem.listId, lists.map((l) => l.id)), eq(listItem.checked, true), gte(listItem.checkedAt, trip.startedAt)))
        .orderBy(desc(listItem.checkedAt))
        .limit(1)
    : [];
  const shown = lists.map((l) => ({
    id: l.id,
    name: l.name,
    visibility: l.visibility,
    total: byList.get(l.id)?.total ?? 0,
    done: byList.get(l.id)?.done ?? 0,
  }));
  return {
    id: trip.id,
    householdId: trip.householdId,
    shopper: { userId: trip.shopperId, name: shopper?.name ?? "Former member" },
    chatId: trip.chatId,
    announce: trip.announce,
    days: trip.days,
    lists: shown,
    /** Lists on the trip this viewer can't open, such as the shopper's own. */
    otherLists: Math.max(0, trip.listIds.length - shown.length),
    total: shown.reduce((n, l) => n + l.total, 0),
    done: shown.reduce((n, l) => n + l.done, 0),
    lastTicked: last?.at ? { text: last.text, at: last.at, byShopper: last.by === trip.shopperId } : null,
    /** Late additions still waiting for the shopper, oldest first. */
    requests: (await Promise.all(
      (
        await db
          .select({ id: tripRequest.id })
          .from(tripRequest)
          .where(and(eq(tripRequest.tripId, trip.id), eq(tripRequest.status, "open")))
          .orderBy(asc(tripRequest.createdAt))
      ).map((r) => requestView(db, viewer, r.id, trip)),
    )).filter((r) => r !== null),
    startedAt: trip.startedAt,
    endedAt: trip.endedAt,
  };
}

/** Everyone in the household, longest-standing first. */
async function householdIds(db: Db, householdId: string): Promise<string[]> {
  const rows = await db.select({ userId: member.userId }).from(member).where(eq(member.organizationId, householdId)).orderBy(asc(member.createdAt));
  return rows.map((r) => r.userId);
}

async function postAs(db: Db, viewer: Viewer, chatId: string, body: string, attachment: { type: "shopping_trip" | "trip_request"; id: string } | null) {
  const [row] = await db.insert(chatMessage).values({ id: randomUUID(), chatId, authorId: viewer.userId, body, attachment }).returning();
  await db.update(chat).set({ lastMessageAt: row!.createdAt }).where(eq(chat.id, chatId));
  await db
    .insert(chatRead)
    .values({ chatId, userId: viewer.userId, readAt: row!.createdAt })
    .onConflictDoUpdate({ target: [chatRead.chatId, chatRead.userId], set: { readAt: row!.createdAt } });
}

function joinNames(names: string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/**
 * Called when an item is ticked or unticked anywhere in the app. The trip's
 * card in the chat shows the progress, so this only tells the chat to reload:
 * no message per tick. Only for lists the whole household can see.
 */
export async function tripItemTicked(db: Db, _viewer: Viewer, list: ListRow, _item: { id: string; text: string; checked: boolean }) {
  if (list.householdId === null || list.visibility !== "household") return;
  const trips = await db
    .select()
    .from(shoppingTrip)
    .where(and(eq(shoppingTrip.householdId, list.householdId), isNull(shoppingTrip.endedAt), sql`${list.id} = any(${shoppingTrip.listIds})`));
  for (const trip of trips) {
    const c = await db.query.chat.findFirst({ where: eq(chat.id, trip.chatId) });
    if (c) await tellChat(db, c);
  }
}

export const trips = new Hono<AppEnv>()
  /** Trips going on now in the viewer's households, the viewer's own first. */
  .get("/", async (c) => {
    const { db, viewer } = c.var;
    const households = [...viewer.memberships.keys()];
    if (households.length === 0) return c.json([]);
    const rows = await db
      .select({ id: shoppingTrip.id, shopperId: shoppingTrip.shopperId })
      .from(shoppingTrip)
      .where(and(inArray(shoppingTrip.householdId, households), isNull(shoppingTrip.endedAt)))
      .orderBy(desc(shoppingTrip.startedAt));
    rows.sort((a, b) => Number(b.shopperId === viewer.userId) - Number(a.shopperId === viewer.userId));
    return c.json((await Promise.all(rows.map((r) => tripView(db, viewer, r.id)))).filter((t) => t !== null));
  })

  .get("/:id", async (c) => {
    const { db, viewer } = c.var;
    const view = await tripView(db, viewer, c.req.param("id"));
    return view ? c.json(view) : c.json({ error: "Not found" }, 404);
  })

  /** Starts a trip: says so in the household chat, and lets the household know. */
  .post("/", async (c) => {
    const { db, viewer } = c.var;
    const input = startShoppingTripSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!input.success) return c.json({ error: "Pick at least one list" }, 400);
    const householdId = [...viewer.memberships.keys()][0];
    if (!householdId) return c.json({ error: "Set up a household first" }, 404);

    // One trip at a time: carry on with the one going.
    const going = await db.query.shoppingTrip.findFirst({ where: and(eq(shoppingTrip.shopperId, viewer.userId), isNull(shoppingTrip.endedAt)) });
    if (going) return c.json((await tripView(db, viewer, going.id))!, 200);

    const listIds = [...new Set(input.data.listIds)];
    const lists = await db.select().from(shoppingList).where(inArray(shoppingList.id, listIds));
    for (const l of lists) {
      const mine = l.householdId === null && l.ownerId === viewer.userId;
      if (!(await loadAccess(db, viewer, "shopping_list", l)).view || !(mine || l.householdId === householdId)) {
        return c.json({ error: "You can only shop for your household's lists and your own" }, 400);
      }
    }
    if (lists.length !== listIds.length) return c.json({ error: "One of those lists isn't there any more" }, 404);

    const me = await db.query.user.findFirst({ where: eq(user.id, viewer.userId), columns: { name: true } });
    const name = me?.name ?? "Someone";
    const everyone = await householdIds(db, householdId);
    // A chat of its own for every trip, which the whole household reads. It's archived when the trip ends.
    const { ch, trip } = await db.transaction(async (tx) => {
      const [ch] = await tx.insert(chat).values({ householdId, kind: "trip", title: `${name}'s Shopping Trip`, createdBy: viewer.userId }).returning();
      const [trip] = await tx
        .insert(shoppingTrip)
        .values({
          householdId,
          shopperId: viewer.userId,
          chatId: ch!.id,
          listIds,
          announce: input.data.announce,
          days: input.data.days ? [...new Set(input.data.days)].sort() : null,
        })
        .returning();
      return { ch: ch!, trip: trip! };
    });

    const shared = lists.filter((l) => l.visibility === "household").map((l) => l.name);
    const body = shared.length
      ? `I'm going shopping for ${joinNames(shared)}. Ask here if you need anything else, and you'll see things go in the basket.`
      : "I'm going shopping. Ask here if you need anything.";
    await postAs(db, viewer, trip.chatId, body, { type: "shopping_trip", id: trip.id });
    await tellChat(db, ch);
    notify(everyone, { type: "trips" });
    if (trip.announce) {
      pushTo(
        everyone
          .filter((id) => id !== viewer.userId)
          .map((userId) => ({
            userId,
            setting: "shoppingTrips" as const,
            message: { title: `${name} is going shopping`, body: "Add anything you need to the list, or say it in the chat.", url: `/chats/${trip.chatId}`, tag: `trip-${trip.id}` },
          })),
      );
    }
    return c.json((await tripView(db, viewer, trip.id))!, 201);
  })

  /** The shopper is done: says what they got and what they couldn't find, and lets the household know. */
  .post("/:id/finish", async (c) => {
    const { db, viewer } = c.var;
    const trip = await load(db, c.req.param("id"));
    if (!trip || !viewer.memberships.has(trip.householdId)) return c.json({ error: "Not found" }, 404);
    if (trip.shopperId !== viewer.userId) return c.json({ error: "Only the shopper can finish the trip" }, 403);
    if (trip.endedAt) return c.json((await tripView(db, viewer, trip.id))!);

    await db.update(shoppingTrip).set({ endedAt: new Date() }).where(eq(shoppingTrip.id, trip.id));
    const view = (await tripView(db, viewer, trip.id))!;
    const me = view.shopper.name;

    // What's left, named only for lists the whole household can see.
    const shared = view.lists.filter((l) => l.visibility === "household").map((l) => l.id);
    const left = shared.length
      ? await db
          .select({ text: listItem.text })
          .from(listItem)
          .where(and(inArray(listItem.listId, shared), eq(listItem.checked, false)))
          .orderBy(...itemOrder)
      : [];
    let body = view.total === 0 ? "Done shopping." : `Done shopping: got ${view.done} of ${view.total}.`;
    if (left.length) {
      const names = left.slice(0, 8).map((l) => l.text);
      body += ` Still to get: ${joinNames(left.length > 8 ? [...names, `${left.length - 8} more`] : names)}.`;
    }
    await postAs(db, viewer, trip.chatId, body, null);
    // Late additions nobody decided on go with the trip.
    await db
      .update(tripRequest)
      .set({ status: "declined", decidedAt: new Date() })
      .where(and(eq(tripRequest.tripId, trip.id), eq(tripRequest.status, "open")));
    // The trip's chat is done with: off the chat list, still there to look up. Trips from before
    // trips had chats of their own ran in the household chat, which stays.
    const [ch] = await db
      .update(chat)
      .set({ archivedAt: sql`case when ${chat.kind} = 'trip' then now() else ${chat.archivedAt} end` })
      .where(eq(chat.id, trip.chatId))
      .returning();
    await tellChat(db, ch!);
    const everyone = await householdIds(db, trip.householdId);
    notify(everyone, { type: "trips" });
    if (trip.announce) {
      pushTo(
        everyone
          .filter((id) => id !== viewer.userId)
          .map((userId) => ({
            userId,
            setting: "shoppingTrips" as const,
            message: {
              title: `${me} is done shopping`,
              body: view.total ? `Got ${view.done} of ${view.total}.` : "Back soon.",
              url: `/chats/${trip.chatId}`,
              // Replaces the "going shopping" notification.
              tag: `trip-${trip.id}`,
            },
          })),
      );
    }
    return c.json((await tripView(db, viewer, trip.id))!);
  })

  /**
   * "Can you also get...?" from someone else in the household while the trip
   * is on. It goes in the trip's chat as a card, and the shopper gets a
   * notification. Nothing goes on the list until the shopper adds it.
   */
  .post("/:id/requests", async (c) => {
    const { db, viewer } = c.var;
    const trip = await load(db, c.req.param("id"));
    if (!trip || !viewer.memberships.has(trip.householdId)) return c.json({ error: "Not found" }, 404);
    if (trip.endedAt) return c.json({ error: "This trip is over" }, 409);
    if (trip.shopperId === viewer.userId) return c.json({ error: "You're the shopper: add it to the list" }, 400);
    const input = tripRequestSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!input.success) return c.json({ error: "Say what you'd like" }, 400);

    const [r] = await db
      .insert(tripRequest)
      .values({ tripId: trip.id, householdId: trip.householdId, requestedBy: viewer.userId, ...input.data })
      .returning();
    const label = requestLabel(r!);
    await postAs(db, viewer, trip.chatId, `Can you also get ${label}?`, { type: "trip_request", id: r!.id });
    const ch = (await db.query.chat.findFirst({ where: eq(chat.id, trip.chatId) }))!;
    await tellChat(db, ch);
    notify(await householdIds(db, trip.householdId), { type: "trips" });
    const me = await db.query.user.findFirst({ where: eq(user.id, viewer.userId), columns: { name: true } });
    // Only the shopper hears about it: they're the one who can do something about it now.
    pushTo([
      {
        userId: trip.shopperId,
        message: { title: `${me?.name ?? "Someone"} asks for ${label}`, body: "Add it to your list, or say no.", url: `/shop/${trip.id}`, tag: `trip-request-${r!.id}` },
      },
    ]);
    return c.json((await requestView(db, viewer, r!.id, trip))!, 201);
  })

  /**
   * The shopper decides on a late addition: `add` puts it on one of the
   * trip's lists (the first one everyone can see, unless they pick), `decline`
   * says no. The person who asked can `withdraw` it while it's open.
   */
  .post("/:id/requests/:requestId/:action{add|decline|withdraw}", async (c) => {
    const { db, viewer } = c.var;
    const trip = await load(db, c.req.param("id"));
    const r = await loadRequest(db, c.req.param("requestId"));
    if (!trip || !r || r.tripId !== trip.id || !viewer.memberships.has(trip.householdId)) return c.json({ error: "Not found" }, 404);
    const action = c.req.param("action") as "add" | "decline" | "withdraw";
    if (action === "withdraw" ? r.requestedBy !== viewer.userId : trip.shopperId !== viewer.userId) {
      return c.json({ error: action === "withdraw" ? "Only the person who asked can take it back" : "Only the shopper can decide" }, 403);
    }
    if (r.status !== "open") return c.json({ error: "This was already decided" }, 409);
    if (trip.endedAt) return c.json({ error: "This trip is over" }, 409);

    let itemId: string | null = null;
    if (action === "add") {
      const body = z.object({ listId: z.uuid().optional() }).safeParse(await c.req.json().catch(() => ({})));
      const rows = await db.select().from(shoppingList).where(inArray(shoppingList.id, trip.listIds));
      const editable: ListRow[] = [];
      for (const l of rows) if ((await loadAccess(db, viewer, "shopping_list", l)).edit) editable.push(l);
      editable.sort((a, b) => trip.listIds.indexOf(a.id) - trip.listIds.indexOf(b.id));
      const picked = body.success && body.data.listId ? editable.find((l) => l.id === body.data.listId) : undefined;
      const list = picked ?? editable.find((l) => l.visibility === "household") ?? editable[0];
      if (!list) return c.json({ error: "None of this trip's lists are there any more" }, 404);
      // On the list as the person who asked for it.
      const added = await db.transaction((tx) =>
        addTyped(tx, list.id, { text: r.text, quantity: r.quantity, unit: r.unit, source: "chat", addedBy: r.requestedBy }),
      );
      itemId = added!.item.id;
      await db.update(shoppingList).set({ updatedAt: new Date() }).where(eq(shoppingList.id, list.id));
      notify(await viewersOf(db, "shopping_list", list), { type: "list", id: list.id });
    }
    const status = action === "add" ? "added" : action === "decline" ? "declined" : "withdrawn";
    await db.update(tripRequest).set({ status, itemId, decidedAt: new Date() }).where(eq(tripRequest.id, r.id));
    const ch = (await db.query.chat.findFirst({ where: eq(chat.id, trip.chatId) }))!;
    await tellChat(db, ch);
    notify(await householdIds(db, trip.householdId), { type: "trips" });
    return c.json((await requestView(db, viewer, r.id))!);
  });
