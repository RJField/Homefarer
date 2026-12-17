import { randomUUID } from "node:crypto";
import { startShoppingTripSchema } from "@homefarer/shared";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";

import { loadAccess } from "../access";
import type { AppEnv } from "../app";
import type { Db } from "../db";
import { chat, chatMember, chatMessage, chatRead, listItem, member, shoppingList, shoppingTrip, user } from "../db/schema";
import { notify } from "../live";
import { pushTo } from "../push";
import { tellChat } from "./chats";

/**
 * "I'm going shopping": the shopper picks lists and gets them as one list to
 * tick off. A chat with the whole household goes with it, where the app says
 * who is shopping and each item as it's ticked, so nobody asks "did you get
 * the milk?". Starting and finishing can notify the household.
 *
 * Privacy: everyone in the household is in the trip's chat, so only items on
 * lists the whole household can see are posted there. Ticks on the shopper's
 * private lists, or lists shared with picked people, stay off the chat.
 */

type Viewer = AppEnv["Variables"]["viewer"];
type Trip = typeof shoppingTrip.$inferSelect;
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

/** A trip as this viewer sees it: who, which lists they can open, and how far along. */
export async function tripView(db: Db, viewer: Viewer, id: string) {
  const trip = await load(db, id);
  if (!trip || !viewer.memberships.has(trip.householdId)) return null;
  const shopper = await db.query.user.findFirst({ where: eq(user.id, trip.shopperId), columns: { id: true, name: true } });
  const lists = await visibleLists(db, viewer, trip);
  const counts = lists.length
    ? await db
        .select({
          listId: listItem.listId,
          total: sql<number>`count(*)::int`,
          done: sql<number>`count(*) filter (where ${listItem.checked})::int`,
        })
        .from(listItem)
        .where(inArray(listItem.listId, lists.map((l) => l.id)))
        .groupBy(listItem.listId)
    : [];
  const byList = new Map(counts.map((c) => [c.listId, c]));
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
    lists: shown,
    /** Lists on the trip this viewer can't open, such as the shopper's own. */
    otherLists: Math.max(0, trip.listIds.length - shown.length),
    total: shown.reduce((n, l) => n + l.total, 0),
    done: shown.reduce((n, l) => n + l.done, 0),
    startedAt: trip.startedAt,
    endedAt: trip.endedAt,
  };
}

/** Everyone in the household, longest-standing first. */
async function householdIds(db: Db, householdId: string): Promise<string[]> {
  const rows = await db.select({ userId: member.userId }).from(member).where(eq(member.organizationId, householdId)).orderBy(asc(member.createdAt));
  return rows.map((r) => r.userId);
}

async function postAs(db: Db, viewer: Viewer, chatId: string, body: string, attachment: { type: "shopping_trip" | "shopping_tick"; id: string } | null) {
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
 * Called when an item is ticked or unticked anywhere in the app. Posts it in
 * the chat of every trip going on for that list, or takes the post back when
 * the item is unticked. Only for lists the whole household can see.
 */
export async function tripItemTicked(db: Db, viewer: Viewer, list: ListRow, item: { id: string; text: string; checked: boolean }) {
  if (list.householdId === null || list.visibility !== "household") return;
  const trips = await db
    .select()
    .from(shoppingTrip)
    .where(and(eq(shoppingTrip.householdId, list.householdId), isNull(shoppingTrip.endedAt), sql`${list.id} = any(${shoppingTrip.listIds})`));
  for (const trip of trips) {
    // Someone who joined the household after the trip started isn't in its chat.
    const [inChat] = await db
      .select({ one: chatMember.userId })
      .from(chatMember)
      .where(and(eq(chatMember.chatId, trip.chatId), eq(chatMember.userId, viewer.userId)));
    if (!inChat) continue;
    const tick = { type: "shopping_tick", id: item.id };
    // Ticked twice (an offline edit replayed) or unticked: no earlier post stays.
    await db.delete(chatMessage).where(and(eq(chatMessage.chatId, trip.chatId), sql`${chatMessage.attachment} @> ${JSON.stringify(tick)}::jsonb`));
    if (item.checked) await postAs(db, viewer, trip.chatId, `✓ ${item.text} · ${list.name}`, { type: "shopping_tick", id: item.id });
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
    return c.json((await Promise.all(rows.map((r) => tripView(db, viewer, r.id)))).filter(Boolean));
  })

  .get("/:id", async (c) => {
    const { db, viewer } = c.var;
    const view = await tripView(db, viewer, c.req.param("id"));
    return view ? c.json(view) : c.json({ error: "Not found" }, 404);
  })

  /** Starts a trip: makes its chat, says so there, and lets the household know. */
  .post("/", async (c) => {
    const { db, viewer } = c.var;
    const input = startShoppingTripSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!input.success) return c.json({ error: "Pick at least one list" }, 400);
    const householdId = [...viewer.memberships.keys()][0];
    if (!householdId) return c.json({ error: "Set up a household first" }, 404);

    // One trip at a time: carry on with the one going.
    const going = await db.query.shoppingTrip.findFirst({ where: and(eq(shoppingTrip.shopperId, viewer.userId), isNull(shoppingTrip.endedAt)) });
    if (going) return c.json(await tripView(db, viewer, going.id), 200);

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
    const trip = await db.transaction(async (tx) => {
      const [ch] = await tx.insert(chat).values({ householdId, kind: "group", title: `${name} is shopping`, createdBy: viewer.userId }).returning();
      await tx.insert(chatMember).values(everyone.map((userId) => ({ chatId: ch!.id, userId })));
      const [row] = await tx
        .insert(shoppingTrip)
        .values({ householdId, shopperId: viewer.userId, chatId: ch!.id, listIds, announce: input.data.announce })
        .returning();
      return row!;
    });

    const shared = lists.filter((l) => l.visibility === "household").map((l) => l.name);
    const body = shared.length
      ? `I'm going shopping for ${joinNames(shared)}. Add anything you need, and you'll see here as things go in the basket.`
      : "I'm going shopping. Tell me here if you need anything.";
    await postAs(db, viewer, trip.chatId, body, { type: "shopping_trip", id: trip.id });
    const ch = (await db.query.chat.findFirst({ where: eq(chat.id, trip.chatId) }))!;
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
    return c.json(await tripView(db, viewer, trip.id), 201);
  })

  /** The shopper is done: says what they got and what they couldn't find, and lets the household know. */
  .post("/:id/finish", async (c) => {
    const { db, viewer } = c.var;
    const trip = await load(db, c.req.param("id"));
    if (!trip || !viewer.memberships.has(trip.householdId)) return c.json({ error: "Not found" }, 404);
    if (trip.shopperId !== viewer.userId) return c.json({ error: "Only the shopper can finish the trip" }, 403);
    if (trip.endedAt) return c.json(await tripView(db, viewer, trip.id));

    await db.update(shoppingTrip).set({ endedAt: new Date() }).where(eq(shoppingTrip.id, trip.id));
    const view = (await tripView(db, viewer, trip.id))!;
    const me = view.shopper.name;
    await db.update(chat).set({ title: `${me}'s shop` }).where(eq(chat.id, trip.chatId));

    // What's left, named only for lists the whole household can see.
    const shared = view.lists.filter((l) => l.visibility === "household").map((l) => l.id);
    const left = shared.length
      ? await db
          .select({ text: listItem.text })
          .from(listItem)
          .where(and(inArray(listItem.listId, shared), eq(listItem.checked, false)))
          .orderBy(asc(listItem.createdAt))
      : [];
    let body = view.total === 0 ? "Done shopping." : `Done shopping: got ${view.done} of ${view.total}.`;
    if (left.length) {
      const names = left.slice(0, 8).map((l) => l.text);
      body += ` Still to get: ${joinNames(left.length > 8 ? [...names, `${left.length - 8} more`] : names)}.`;
    }
    await postAs(db, viewer, trip.chatId, body, null);
    const ch = (await db.query.chat.findFirst({ where: eq(chat.id, trip.chatId) }))!;
    await tellChat(db, ch);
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
    return c.json(await tripView(db, viewer, trip.id));
  });
