import { formatAmount } from "@homefarer/shared";
import { and, asc, desc, eq, gte, inArray } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";

import { AiUnavailable } from "../ai";
import { currentAi } from "../ai/current";
import type { AppEnv } from "../app";
import { converseWithAi, type MyItem, type Reply, type Turn } from "../checkin/converse";
import { extractWithRules } from "../checkin/extract";
import type { Db } from "../db";
import { checkin, checkinMessage, listItem, listItemContribution, member, shoppingList, user } from "../db/schema";
import { addIngredientsToList, recomputeItems } from "../lists/add-ingredients";
import { notify, type LiveMessage } from "../live";

const weekSchema = z.iso.date().refine((d) => new Date(`${d}T00:00:00Z`).getUTCDay() === 1, "week must be a Monday");
const messageSchema = z.object({ body: z.string().trim().min(1).max(1000) });

type Checkin = typeof checkin.$inferSelect;

async function members(db: Db, householdId: string) {
  return db
    .select({ userId: member.userId, name: user.name })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .where(eq(member.organizationId, householdId))
    .orderBy(asc(member.createdAt));
}

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

function listNames(names: string[]): string {
  return names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

function describe(items: { text: string; quantity: number | null; unit: string | null }[]): string {
  return listNames(items.map((i) => [formatAmount(i.quantity, i.unit), i.text].filter(Boolean).join(" ")));
}

/** The household's list for the week: its most recently used shared list, or a new one. */
async function weeklyList(db: Db, householdId: string, ownerId: string) {
  const [existing] = await db
    .select()
    .from(shoppingList)
    .where(and(eq(shoppingList.householdId, householdId), eq(shoppingList.visibility, "household")))
    .orderBy(desc(shoppingList.updatedAt))
    .limit(1);
  if (existing) return existing;
  const [created] = await db
    .insert(shoppingList)
    .values({ name: "Weekly groceries", kind: "household", householdId, visibility: "household", ownerId })
    .returning();
  return created!;
}

async function view(db: Db, c: Checkin) {
  const people = await members(db, c.householdId);
  const messages = await db
    .select()
    .from(checkinMessage)
    .where(eq(checkinMessage.checkinId, c.id))
    .orderBy(asc(checkinMessage.createdAt));
  const answered = new Set(messages.map((m) => m.authorId).filter(Boolean));
  const names = new Map(people.map((p) => [p.userId, p.name]));
  const list = c.listId ? await db.query.shoppingList.findFirst({ where: eq(shoppingList.id, c.listId) }) : undefined;
  return {
    id: c.id,
    weekStart: c.weekStart,
    list: list ? { id: list.id, name: list.name } : null,
    /** Whether the app can hold a real conversation; without AI it only picks up plain lists. */
    ai: currentAi() !== null,
    members: people.map((p) => ({ userId: p.userId, name: p.name, answered: answered.has(p.userId) })),
    messages: messages.map((m) => ({
      id: m.id,
      authorId: m.authorId,
      authorName: m.authorId ? (names.get(m.authorId) ?? "Former member") : null,
      body: m.body,
      added: m.added,
      createdAt: m.createdAt,
    })),
  };
}

function tell(people: { userId: string }[], message: LiveMessage) {
  notify(people.map((p) => p.userId), message);
}

/**
 * What this person put on the list through this week's check-in and could
 * still change: unticked lines with a part they said in the chat.
 */
async function myItems(db: Db, c: Checkin, listId: string, userId: string) {
  const rows = await db
    .select({
      contributionId: listItemContribution.id, itemId: listItem.id, text: listItem.text,
      quantity: listItemContribution.quantity, unit: listItemContribution.unit,
    })
    .from(listItemContribution)
    .innerJoin(listItem, eq(listItem.id, listItemContribution.listItemId))
    .where(
      and(
        eq(listItem.listId, listId), eq(listItem.checked, false), eq(listItemContribution.source, "chat"),
        eq(listItemContribution.addedBy, userId), gte(listItemContribution.createdAt, c.createdAt),
      ),
    )
    .orderBy(asc(listItemContribution.createdAt));
  const items: (MyItem & { itemId: string; contributionIds: string[] })[] = [];
  for (const r of rows) {
    const same = items.find((i) => i.itemId === r.itemId);
    if (!same) {
      items.push({ ref: String(items.length + 1), itemId: r.itemId, text: r.text, quantity: r.quantity, unit: r.unit, contributionIds: [r.contributionId] });
      continue;
    }
    same.contributionIds.push(r.contributionId);
    // Several parts in the same unit add up; otherwise the amount is left out.
    if (same.quantity !== null && r.quantity !== null && same.unit === r.unit) same.quantity += r.quantity;
    else same.quantity = same.unit = null;
  }
  return items;
}

/** The rest of the list, unticked, as a shopper reads it. No names. */
async function otherItems(db: Db, listId: string, skip: Set<string>) {
  const rows = await db
    .select({ id: listItem.id, text: listItem.text, quantity: listItem.quantity, unit: listItem.unit })
    .from(listItem)
    .where(and(eq(listItem.listId, listId), eq(listItem.checked, false)))
    .orderBy(asc(listItem.createdAt));
  return rows.filter((r) => !skip.has(r.id)).map((r) => describe([r]));
}

/** This person's messages in the check-in and the app's replies to them, most recent last. */
async function conversationWith(db: Db, checkinId: string, userId: string): Promise<Turn[]> {
  const messages = await db
    .select({ authorId: checkinMessage.authorId, body: checkinMessage.body })
    .from(checkinMessage)
    .where(eq(checkinMessage.checkinId, checkinId))
    .orderBy(asc(checkinMessage.createdAt));
  const turns: Turn[] = [];
  for (let i = 0; i < messages.length; i++) {
    if (messages[i]!.authorId !== userId) continue;
    turns.push({ from: "person", text: messages[i]!.body });
    // The app answers each message right after it.
    const next = messages.slice(i + 1).find((m) => m.authorId === null);
    if (next) turns.push({ from: "homefarer", text: next.body });
  }
  return turns.slice(-12);
}

export const checkins = new Hono<AppEnv>()
  /**
   * This week's check-in for the viewer's household, started on first open.
   * `week` is the Monday of the week in the person's own time zone.
   */
  .get("/current", async (c) => {
    const { db, viewer } = c.var;
    const week = weekSchema.safeParse(c.req.query("week"));
    if (!week.success) return c.json({ error: "Give week as the date of a Monday" }, 400);
    const householdId = [...viewer.memberships.keys()][0];
    if (!householdId) return c.json({ error: "Set up a household first" }, 404);

    let row = await db.query.checkin.findFirst({
      where: and(eq(checkin.householdId, householdId), eq(checkin.weekStart, week.data)),
    });
    // The app peeks (create=0) to show a summary without starting the week's chat.
    if (!row && c.req.query("create") === "0") return c.json(null);
    if (!row) {
      const list = await weeklyList(db, householdId, viewer.userId);
      const [created] = await db
        .insert(checkin)
        .values({ householdId, weekStart: week.data, listId: list.id })
        .onConflictDoNothing()
        .returning();
      if (created) {
        const people = await members(db, householdId);
        await db.insert(checkinMessage).values({
          checkinId: created.id,
          authorId: null,
          body:
            `What do we need this week? Tell me here and I'll put it on ${list.name}. ` +
            `Waiting to hear from ${listNames(people.map((p) => firstName(p.name)))}.`,
        });
        tell(people, { type: "checkin", id: created.id });
      }
      row = created ?? (await db.query.checkin.findFirst({
        where: and(eq(checkin.householdId, householdId), eq(checkin.weekStart, week.data)),
      }))!;
    }
    return c.json(await view(db, row));
  })

  /**
   * A member says something. With AI, the app reads it as part of a conversation:
   * it adds, changes or takes off what this person asked for, answers questions
   * and asks a follow-up when that helps. Without AI, it only picks up plain lists.
   */
  .post("/:id/messages", async (c) => {
    const { db, viewer } = c.var;
    const id = c.req.param("id");
    if (!z.uuid().safeParse(id).success) return c.json({ error: "Not found" }, 404);
    const row = await db.query.checkin.findFirst({ where: eq(checkin.id, id) });
    if (!row || !viewer.memberships.has(row.householdId)) return c.json({ error: "Not found" }, 404);
    const input = messageSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!input.success) return c.json({ error: "Write a message first" }, 400);
    const body = input.data.body;

    // The list may have been deleted since the week started: pick or make another.
    let list = row.listId ? await db.query.shoppingList.findFirst({ where: eq(shoppingList.id, row.listId) }) : undefined;
    if (!list) {
      list = await weeklyList(db, row.householdId, viewer.userId);
      await db.update(checkin).set({ listId: list.id }).where(eq(checkin.id, row.id));
    }

    const ai = currentAi();
    let reply: Reply | null = null;
    let mine: (MyItem & { itemId: string; contributionIds: string[] })[] = [];
    if (ai) {
      try {
        mine = await myItems(db, row, list.id, viewer.userId);
        const others = await otherItems(db, list.id, new Set(mine.map((m) => m.itemId)));
        const history = await conversationWith(db, row.id, viewer.userId);
        reply = await converseWithAi(ai, { history, mine, others, message: body });
      } catch (e) {
        if (!(e instanceof AiUnavailable)) console.error(`AI (${ai.name}) failed in the check-in:`, e);
      }
    }
    const usedRules = reply === null;
    if (!reply) {
      const extracted = extractWithRules(body);
      reply = { say: "", add: extracted.items, change: [], remove: [], nothingNeeded: extracted.nothingNeeded };
    }

    const people = await members(db, row.householdId);
    const before = await db
      .selectDistinct({ authorId: checkinMessage.authorId })
      .from(checkinMessage)
      .where(eq(checkinMessage.checkinId, row.id));
    const answered = new Set([...before.map((b) => b.authorId), viewer.userId]);
    const waiting = people.filter((p) => !answered.has(p.userId)).map((p) => firstName(p.name));
    const wasWaiting = people.some((p) => p.userId === viewer.userId) && !before.some((b) => b.authorId === viewer.userId);

    const byRef = new Map(mine.map((m) => [m.ref, m]));
    const changed = reply.change.flatMap((ch) => {
      const was = byRef.get(ch.ref);
      return was ? [{ was, now: ch.item }] : [];
    });
    const removed = reply.remove.flatMap((ref) => byRef.get(ref) ?? []);
    const toAdd = [...reply.add, ...changed.map((ch) => ch.now)];
    const listChanged = toAdd.length > 0 || removed.length > 0;
    const r = reply;

    await db.transaction(async (tx) => {
      // A change takes this person's part off the line, then adds the new version.
      const takeOff = [...removed, ...changed.map((ch) => ch.was)];
      if (takeOff.length > 0) {
        await tx.delete(listItemContribution).where(inArray(listItemContribution.id, takeOff.flatMap((m) => m.contributionIds)));
        await recomputeItems(tx, takeOff.map((m) => m.itemId));
      }
      await tx.insert(checkinMessage).values({ checkinId: row.id, authorId: viewer.userId, body, added: toAdd });
      if (toAdd.length > 0) {
        await addIngredientsToList(tx, {
          listId: list.id, userId: viewer.userId, source: "chat",
          batches: [{ ingredients: toAdd.map((i) => ({ name: i.text, quantity: i.quantity, unit: i.unit })), fromServings: 1, toServings: 1, origin: { addedBy: viewer.userId } }],
        });
      }

      const parts: string[] = [];
      if (r.add.length > 0) parts.push(`Added ${describe(r.add)} to ${list.name}.`);
      if (changed.length > 0) parts.push(`Changed ${listNames(changed.map((ch) => `${describe([ch.was])} to ${describe([ch.now])}`))}.`);
      if (removed.length > 0) parts.push(`Took ${describe(removed)} off the list.`);
      if (r.say) parts.push(r.say);
      else if (r.nothingNeeded) parts.push("Got it, nothing for you this week.");
      else if (!listChanged) {
        parts.push(
          !usedRules
            ? "Got it."
            : ai
              ? `I couldn't find anything to add. Try something like "oat milk, 2 lemons".`
              : `I couldn't tell what to add from that. Without AI I only pick up plain lists, like "oat milk, 2 lemons".`,
        );
      }
      if (wasWaiting && (listChanged || r.nothingNeeded)) {
        if (waiting.length > 0) parts.push(`Still waiting to hear from ${listNames(waiting)}.`);
        else parts.push("That's everyone for this week.");
      }
      // Reply a moment after the member's message, so the two always sort in order.
      await tx.insert(checkinMessage).values({
        checkinId: row.id, authorId: null, body: parts.join(" "), createdAt: new Date(Date.now() + 1),
      });
    });

    tell(people, { type: "checkin", id: row.id });
    if (listChanged) tell(people, { type: "list", id: list.id });
    return c.json(await view(db, row), 201);
  });
