import { formatAmount } from "@homefarer/shared";
import { and, asc, desc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";

import { AiUnavailable } from "../ai";
import { currentAi } from "../ai/current";
import type { AppEnv } from "../app";
import { extractWithAi, extractWithRules, type Extracted, type WantedItem } from "../checkin/extract";
import type { Db } from "../db";
import { checkin, checkinMessage, member, shoppingList, user } from "../db/schema";
import { addIngredientsToList } from "../lists/add-ingredients";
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

function describe(items: WantedItem[]): string {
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

  /** A member says what they need. The items go on the week's list, and the app answers. */
  .post("/:id/messages", async (c) => {
    const { db, viewer } = c.var;
    const id = c.req.param("id");
    if (!z.uuid().safeParse(id).success) return c.json({ error: "Not found" }, 404);
    const row = await db.query.checkin.findFirst({ where: eq(checkin.id, id) });
    if (!row || !viewer.memberships.has(row.householdId)) return c.json({ error: "Not found" }, 404);
    const input = messageSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!input.success) return c.json({ error: "Write a message first" }, 400);

    const ai = currentAi();
    let extracted: Extracted;
    if (ai) {
      try {
        extracted = await extractWithAi(ai, input.data.body);
      } catch (e) {
        if (!(e instanceof AiUnavailable)) console.error(`AI (${ai.name}) failed reading a check-in message:`, e);
        extracted = extractWithRules(input.data.body);
      }
    } else {
      extracted = extractWithRules(input.data.body);
    }

    // The list may have been deleted since the week started: pick or make another.
    let list = row.listId ? await db.query.shoppingList.findFirst({ where: eq(shoppingList.id, row.listId) }) : undefined;
    if (!list) {
      list = await weeklyList(db, row.householdId, viewer.userId);
      await db.update(checkin).set({ listId: list.id }).where(eq(checkin.id, row.id));
    }

    const people = await members(db, row.householdId);
    const before = await db
      .selectDistinct({ authorId: checkinMessage.authorId })
      .from(checkinMessage)
      .where(eq(checkinMessage.checkinId, row.id));
    const answered = new Set([...before.map((b) => b.authorId), viewer.userId]);
    const waiting = people.filter((p) => !answered.has(p.userId)).map((p) => firstName(p.name));
    const wasWaiting = people.some((p) => p.userId === viewer.userId) && !before.some((b) => b.authorId === viewer.userId);

    await db.transaction(async (tx) => {
      await tx.insert(checkinMessage).values({ checkinId: row.id, authorId: viewer.userId, body: input.data.body, added: extracted.items });
      if (extracted.items.length > 0) {
        await addIngredientsToList(tx, {
          listId: list.id, userId: viewer.userId, source: "chat",
          batches: [{ ingredients: extracted.items.map((i) => ({ name: i.text, quantity: i.quantity, unit: i.unit })), fromServings: 1, toServings: 1, origin: { addedBy: viewer.userId } }],
        });
      }
      const parts = [
        extracted.items.length > 0
          ? `Added ${describe(extracted.items)} to ${list.name}.`
          : extracted.nothingNeeded
            ? "Got it, nothing for you this week."
            : `I couldn't find anything to add. Try something like "oat milk, 2 lemons".`,
      ];
      if (extracted.items.length > 0 || extracted.nothingNeeded) {
        if (waiting.length > 0) parts.push(`Still waiting to hear from ${listNames(waiting)}.`);
        else if (wasWaiting) parts.push("That's everyone for this week.");
      }
      // Reply a moment after the member's message, so the two always sort in order.
      await tx.insert(checkinMessage).values({
        checkinId: row.id, authorId: null, body: parts.join(" "), createdAt: new Date(Date.now() + 1),
      });
    });

    tell(people, { type: "checkin", id: row.id });
    if (extracted.items.length > 0) tell(people, { type: "list", id: list.id });
    return c.json(await view(db, row), 201);
  });

