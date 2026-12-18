import { randomUUID } from "node:crypto";
import { createChatSchema, sendChatMessageSchema } from "@homefarer/shared";
import { and, asc, count, desc, eq, exists, gt, ilike, inArray, isNotNull, isNull, lt, ne, or, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";

import { loadAccess } from "../access";
import type { AppEnv } from "../app";
import type { Db } from "../db";
import { chat, chatMember, chatMessage, chatRead, member, organization, recipe, shoppingList, user, type ChatAttachment } from "../db/schema";
import { notify } from "../live";
import { pushTo } from "../push";
import { proposalView } from "./meal-proposals";
import { requestView, tripView } from "./trips";

type Chat = typeof chat.$inferSelect;
type Viewer = AppEnv["Variables"]["viewer"];

/** The household chat, made the first time anyone looks. */
export async function householdChat(db: Db, householdId: string): Promise<Chat> {
  const found = await db.query.chat.findFirst({ where: and(eq(chat.householdId, householdId), eq(chat.kind, "household")) });
  if (found) return found;
  await db.insert(chat).values({ householdId, kind: "household" }).onConflictDoNothing();
  return (await db.query.chat.findFirst({ where: and(eq(chat.householdId, householdId), eq(chat.kind, "household")) }))!;
}

/** The household chat and each shopping trip's chat are for everyone in the household; other chats list their members. */
export function wholeHousehold(c: Pick<Chat, "kind">): boolean {
  return c.kind === "household" || c.kind === "trip";
}

/** Everyone in a chat: the whole household for its household and trip chats, else the listed members still in the household. */
async function membersOf(db: Db, c: Chat): Promise<{ userId: string; name: string }[]> {
  const inHousehold = db
    .select({ userId: member.userId, name: user.name })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .where(eq(member.organizationId, c.householdId))
    .$dynamic();
  if (wholeHousehold(c)) return inHousehold.orderBy(asc(member.createdAt));
  const listed = await db.select({ userId: chatMember.userId }).from(chatMember).where(eq(chatMember.chatId, c.id));
  const ids = listed.map((l) => l.userId);
  if (ids.length === 0) return [];
  return inHousehold.where(and(eq(member.organizationId, c.householdId), inArray(member.userId, ids))).orderBy(asc(user.name));
}

async function canRead(db: Db, viewer: Viewer, c: Chat | undefined): Promise<boolean> {
  if (!c || !viewer.memberships.has(c.householdId)) return false;
  if (wholeHousehold(c)) return true;
  const [row] = await db
    .select({ one: chatMember.userId })
    .from(chatMember)
    .where(and(eq(chatMember.chatId, c.id), eq(chatMember.userId, viewer.userId)));
  return Boolean(row);
}

async function loadChat(db: Db, viewer: Viewer, id: string): Promise<Chat | null> {
  if (!z.uuid().safeParse(id).success) return null;
  const c = await db.query.chat.findFirst({ where: eq(chat.id, id) });
  return (await canRead(db, viewer, c)) ? c! : null;
}

/** What a shared recipe or list looks like to this viewer: its title only if they may open it. */
async function attachmentView(db: Db, viewer: Viewer, a: ChatAttachment | null) {
  if (!a) return null;
  const { id } = a;
  if (a.type === "shopping_trip") {
    const type = a.type;
    const trip = await tripView(db, viewer, id);
    return trip ? { type, id, title: `${trip.shopper.name} is shopping`, visible: true, trip } : { type, id, title: null, visible: false };
  }
  // The message text says what was ticked; the list was one the household can see.
  if (a.type === "shopping_tick") return { type: a.type, id, title: null, visible: true };
  if (a.type === "trip_request") {
    const type = a.type;
    const request = await requestView(db, viewer, id);
    return request ? { type, id, title: request.text, visible: true, request } : { type, id, title: null, visible: false };
  }
  if (a.type === "meal_proposal") {
    const type = a.type;
    const proposal = await proposalView(db, viewer, id);
    return proposal ? { type, id, title: proposal.title, visible: true, proposal } : { type, id, title: null, visible: false };
  }
  if (a.type === "recipe") {
    const r = await db.query.recipe.findFirst({ where: eq(recipe.id, id) });
    const ok = r && (await loadAccess(db, viewer, "recipe", r)).view;
    return { type: a.type, id, title: ok ? r.title : null, visible: Boolean(ok) };
  }
  const l = await db.query.shoppingList.findFirst({ where: eq(shoppingList.id, id) });
  const ok = l && (await loadAccess(db, viewer, "shopping_list", l)).view;
  return { type: a.type, id, title: ok ? l.name : null, visible: Boolean(ok) };
}

function title(c: Chat, members: { userId: string; name: string }[], viewerId: string, householdName: string): string {
  if (c.title) return c.title;
  if (c.kind === "household") return householdName;
  const others = members.filter((m) => m.userId !== viewerId).map((m) => m.name);
  return others.join(", ") || "Just you";
}

async function summary(db: Db, viewer: Viewer, c: Chat) {
  const members = await membersOf(db, c);
  const household = await db.query.organization.findFirst({ where: eq(organization.id, c.householdId) });
  const [last] = await db.select().from(chatMessage).where(eq(chatMessage.chatId, c.id)).orderBy(desc(chatMessage.createdAt)).limit(1);
  const read = await db.query.chatRead.findFirst({ where: and(eq(chatRead.chatId, c.id), eq(chatRead.userId, viewer.userId)) });
  const [unread] = await db
    .select({ n: count() })
    .from(chatMessage)
    .where(
      and(
        eq(chatMessage.chatId, c.id),
        or(ne(chatMessage.authorId, viewer.userId), sql`${chatMessage.authorId} is null`),
        // Items ticked off on a shopping trip are status, not something to read.
        sql`coalesce(${chatMessage.attachment}->>'type', '') <> 'shopping_tick'`,
        read ? gt(chatMessage.createdAt, read.readAt) : undefined,
      ),
    );
  const names = new Map(members.map((m) => [m.userId, m.name]));
  return {
    id: c.id,
    kind: c.kind,
    title: title(c, members, viewer.userId, household?.name ?? "Household"),
    members,
    lastMessage: last
      ? { body: last.body, authorName: last.authorId ? (names.get(last.authorId) ?? "Former member") : null, hasAttachment: last.attachment !== null, createdAt: last.createdAt }
      : null,
    unread: unread?.n ?? 0,
    lastMessageAt: c.lastMessageAt,
    archivedAt: c.archivedAt,
    createdAt: c.createdAt,
  };
}

/** Tells everyone in the chat to reload it. */
export async function tellChat(db: Db, c: Chat) {
  await tell(db, c);
}

async function tell(db: Db, c: Chat) {
  notify((await membersOf(db, c)).map((m) => m.userId), { type: "chat", id: c.id });
}

/** Lets everyone else in the chat know, on devices where they turned notifications on. No message text. */
async function pushNewMessage(db: Db, authorId: string, c: Chat) {
  const members = await membersOf(db, c);
  const household = await db.query.organization.findFirst({ where: eq(organization.id, c.householdId) });
  const author = members.find((m) => m.userId === authorId)?.name ?? "Someone";
  pushTo(
    members
      .filter((m) => m.userId !== authorId)
      .map((m) => ({
        userId: m.userId,
        message: {
          title: title(c, members, m.userId, household?.name ?? "Household"),
          body: `New message from ${author}`,
          url: `/chats/${c.id}`,
          tag: `chat-${c.id}`,
        },
      })),
  );
}

/**
 * Posts in the household chat as the signed-in person, for things the app
 * shares on their behalf, such as a meal suggestion.
 */
export async function postToHouseholdChat(
  db: Db,
  viewer: Viewer,
  householdId: string,
  message: { body: string; attachment: { type: "recipe" | "list" | "meal_proposal"; id: string } },
): Promise<string> {
  const ch = await householdChat(db, householdId);
  const [row] = await db
    .insert(chatMessage)
    .values({ id: randomUUID(), chatId: ch.id, authorId: viewer.userId, body: message.body, attachment: message.attachment })
    .returning();
  await db.update(chat).set({ lastMessageAt: row!.createdAt }).where(eq(chat.id, ch.id));
  await db
    .insert(chatRead)
    .values({ chatId: ch.id, userId: viewer.userId, readAt: row!.createdAt })
    .onConflictDoUpdate({ target: [chatRead.chatId, chatRead.userId], set: { readAt: row!.createdAt } });
  await tell(db, ch);
  await pushNewMessage(db, viewer.userId, ch);
  return ch.id;
}

/** Tells everyone in the household chat to reload it, such as after a vote. */
export async function refreshHouseholdChat(db: Db, householdId: string) {
  await tell(db, await householdChat(db, householdId));
}

/** Chats this person can read in their households: the household-wide ones and the ones they're in. */
function readable(db: Db, viewer: Viewer, households: string[]) {
  const mine = db.select({ id: chatMember.chatId }).from(chatMember).where(eq(chatMember.userId, viewer.userId));
  return and(inArray(chat.householdId, households), or(inArray(chat.kind, ["household", "trip"]), inArray(chat.id, mine)));
}

export const chats = new Hono<AppEnv>()
  /** The viewer's chats, newest activity first. */
  .get("/", async (c) => {
    const { db, viewer } = c.var;
    const households = [...viewer.memberships.keys()];
    if (households.length === 0) return c.json([]);
    for (const h of households) await householdChat(db, h);
    const rows = await db
      .select()
      .from(chat)
      .where(and(readable(db, viewer, households), isNull(chat.archivedAt)))
      .orderBy(desc(chat.lastMessageAt));
    return c.json(await Promise.all(rows.map((r) => summary(db, viewer, r))));
  })

  /**
   * Archived chats, such as finished shopping trips, newest first. `q` looks
   * for words in the chat's name or its messages.
   */
  .get("/archived", async (c) => {
    const { db, viewer } = c.var;
    const households = [...viewer.memberships.keys()];
    if (households.length === 0) return c.json([]);
    const q = (c.req.query("q") ?? "").trim().slice(0, 100);
    const like = `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
    const rows = await db
      .select()
      .from(chat)
      .where(
        and(
          readable(db, viewer, households),
          isNotNull(chat.archivedAt),
          q
            ? or(
                ilike(chat.title, like),
                exists(db.select({ one: sql`1` }).from(chatMessage).where(and(eq(chatMessage.chatId, chat.id), ilike(chatMessage.body, like)))),
              )
            : undefined,
        ),
      )
      .orderBy(desc(chat.lastMessageAt))
      .limit(50);
    return c.json(await Promise.all(rows.map((r) => summary(db, viewer, r))));
  })

  /** Starts a direct chat (one other person) or a group chat, within the household. */
  .post("/", async (c) => {
    const { db, viewer } = c.var;
    const input = createChatSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!input.success) return c.json({ error: "Pick who to chat with" }, 400);
    const householdId = [...viewer.memberships.keys()][0];
    if (!householdId) return c.json({ error: "Set up a household first" }, 404);
    const others = [...new Set(input.data.memberIds.filter((id) => id !== viewer.userId))];
    const inHousehold = await db
      .select({ userId: member.userId })
      .from(member)
      .where(and(eq(member.organizationId, householdId), inArray(member.userId, others.length ? others : [""])));
    if (others.length === 0 || inHousehold.length !== others.length) return c.json({ error: "You can only chat with people in your household" }, 400);

    const kind = others.length === 1 && !input.data.title ? "direct" : "group";
    if (kind === "direct") {
      // One direct chat per pair: open the existing one.
      const theirs = db.select({ id: chatMember.chatId }).from(chatMember).where(eq(chatMember.userId, others[0]!));
      const mine = db.select({ id: chatMember.chatId }).from(chatMember).where(eq(chatMember.userId, viewer.userId));
      const [existing] = await db
        .select()
        .from(chat)
        .where(and(eq(chat.householdId, householdId), eq(chat.kind, "direct"), inArray(chat.id, theirs), inArray(chat.id, mine)));
      if (existing) return c.json(await summary(db, viewer, existing));
    }
    const created = await db.transaction(async (tx) => {
      const [row] = await tx.insert(chat).values({ householdId, kind, title: input.data.title, createdBy: viewer.userId }).returning();
      await tx.insert(chatMember).values([viewer.userId, ...others].map((userId) => ({ chatId: row!.id, userId })));
      return row!;
    });
    await tell(db, created);
    return c.json(await summary(db, viewer, created), 201);
  })

  /** A page of messages, oldest first. `before` (a message time) pages back. */
  .get("/:id", async (c) => {
    const { db, viewer } = c.var;
    const ch = await loadChat(db, viewer, c.req.param("id"));
    if (!ch) return c.json({ error: "Not found" }, 404);
    const before = c.req.query("before");
    const page = await db
      .select()
      .from(chatMessage)
      .where(and(eq(chatMessage.chatId, ch.id), before && !Number.isNaN(Date.parse(before)) ? lt(chatMessage.createdAt, new Date(before)) : undefined))
      .orderBy(desc(chatMessage.createdAt))
      .limit(50);
    const s = await summary(db, viewer, ch);
    const names = new Map(s.members.map((m) => [m.userId, m.name]));
    const messages = await Promise.all(
      page.reverse().map(async (m) => ({
        id: m.id,
        authorId: m.authorId,
        authorName: m.authorId ? (names.get(m.authorId) ?? "Former member") : null,
        body: m.body,
        attachment: await attachmentView(db, viewer, m.attachment),
        createdAt: m.createdAt,
      })),
    );
    return c.json({ ...s, messages, hasMore: page.length === 50 });
  })

  .post("/:id/messages", async (c) => {
    const { db, viewer } = c.var;
    const ch = await loadChat(db, viewer, c.req.param("id"));
    if (!ch) return c.json({ error: "Not found" }, 404);
    if (ch.archivedAt) return c.json({ error: "This chat is archived" }, 409);
    const input = sendChatMessageSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!input.success) return c.json({ error: "Write a message first" }, 400);
    const { id, body, attachment } = input.data;
    if (attachment && !(await attachmentView(db, viewer, attachment))?.visible) return c.json({ error: "Nothing to share there" }, 404);

    const [row] = await db
      .insert(chatMessage)
      .values({ id, chatId: ch.id, authorId: viewer.userId, body, attachment })
      .onConflictDoNothing({ target: chatMessage.id })
      .returning();
    if (!row) {
      // Sent before (an offline message replayed).
      const existing = await db.query.chatMessage.findFirst({ where: and(eq(chatMessage.id, id), eq(chatMessage.chatId, ch.id)) });
      return existing && existing.authorId === viewer.userId ? c.json({ id }, 200) : c.json({ error: "Message id already used" }, 409);
    }
    await db.update(chat).set({ lastMessageAt: row.createdAt }).where(eq(chat.id, ch.id));
    await db
      .insert(chatRead)
      .values({ chatId: ch.id, userId: viewer.userId, readAt: row.createdAt })
      .onConflictDoUpdate({ target: [chatRead.chatId, chatRead.userId], set: { readAt: row.createdAt } });
    await tell(db, ch);
    await pushNewMessage(db, viewer.userId, ch);
    return c.json({ id }, 201);
  })

  /** Marks everything up to now as read. */
  .post("/:id/read", async (c) => {
    const { db, viewer } = c.var;
    const ch = await loadChat(db, viewer, c.req.param("id"));
    if (!ch) return c.json({ error: "Not found" }, 404);
    const now = new Date();
    await db
      .insert(chatRead)
      .values({ chatId: ch.id, userId: viewer.userId, readAt: now })
      .onConflictDoUpdate({ target: [chatRead.chatId, chatRead.userId], set: { readAt: now } });
    return c.body(null, 204);
  });
