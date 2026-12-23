import { categoryKey, checkStaplesSchema, cycleEnd, cycleStart, weekStaples, type WeekStaple, withoutCycleSpan } from "@homefarer/shared";
import { and, asc, eq, gte, inArray, isNotNull, lte } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";

import { visibleTo } from "../access";
import { aiFailure } from "../ai";
import { aiForHousehold, planCycleFor } from "../ai/household";
import type { AppEnv } from "../app";
import { alreadyListed, applyReply, leaveOffListed, listNames, otherItems, ownItems, type OwnItem } from "../checkin/apply";
import type { AiImage } from "../ai/provider";
import { PICTURE } from "../text/pictures";
import { converseWithAi, type Reply, type Turn } from "../checkin/converse";
import { extractWithRules } from "../checkin/extract";
import type { Db } from "../db";
import { checkin, checkinMessage, listItem, mealPlanEntry, member, recipe, recipeIngredient, shoppingList, user } from "../db/schema";
import { startCycle, weeklyList } from "../lists/plan-cycle";
import { householdCategories } from "./ingredients";
import { asUser } from "../db/request";
import { notify, type LiveMessage } from "../live";

const weekSchema = z.iso.date();
const sinceSchema = z.iso.datetime({ offset: true });
const messageSchema = z.object({ body: z.string().trim().min(1).max(1000) });

type Checkin = typeof checkin.$inferSelect;
type Viewer = AppEnv["Variables"]["viewer"];

/**
 * The staples the household's meals this week use, with the meals that need
 * them. Only recipes the viewer can open count, so a private recipe's
 * ingredients stay private.
 */
async function stapleCheck(db: Db, viewer: Viewer, c: Checkin): Promise<WeekStaple[]> {
  const categories = await householdCategories(db, c.householdId);
  if (!categories.some((e) => e.category === "staple")) return [];
  const meals = await db
    .select({ title: mealPlanEntry.title, recipeId: mealPlanEntry.recipeId })
    .from(mealPlanEntry)
    .innerJoin(recipe, eq(recipe.id, mealPlanEntry.recipeId))
    .where(
      and(
        eq(mealPlanEntry.householdId, c.householdId),
        eq(mealPlanEntry.visibility, "household"),
        gte(mealPlanEntry.day, c.weekStart),
        lte(mealPlanEntry.day, cycleEnd(await planCycleFor(db, c.householdId), c.weekStart)),
        isNotNull(mealPlanEntry.recipeId),
        visibleTo(db, viewer, "recipe", recipe),
      ),
    )
    .orderBy(asc(mealPlanEntry.day), asc(mealPlanEntry.slot));
  if (meals.length === 0) return [];
  const ings = await db
    .select({ recipeId: recipeIngredient.recipeId, name: recipeIngredient.name })
    .from(recipeIngredient)
    .where(inArray(recipeIngredient.recipeId, [...new Set(meals.map((m) => m.recipeId!))]));
  return weekStaples(
    categories,
    meals.map((m) => ({ title: m.title, ingredients: ings.filter((i) => i.recipeId === m.recipeId).map((i) => i.name) })),
  );
}

async function members(db: Db, householdId: string) {
  return db
    .select({ userId: member.userId, name: user.name })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .where(eq(member.organizationId, householdId))
    // Members added in the same instant (a seeded household) fall back to their name.
    .orderBy(asc(member.createdAt), asc(user.name));
}

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

async function view(db: Db, viewer: Viewer, c: Checkin) {
  const ai = (await aiForHousehold(db, c.householdId)) !== null;
  const people = await members(db, c.householdId);
  const messages = await db
    .select()
    .from(checkinMessage)
    .where(eq(checkinMessage.checkinId, c.id))
    .orderBy(asc(checkinMessage.createdAt));
  const answered = new Set(messages.map((m) => m.authorId).filter(Boolean));
  const names = new Map(people.map((p) => [p.userId, p.name]));
  const list = c.listId ? await db.query.shoppingList.findFirst({ where: eq(shoppingList.id, c.listId) }) : undefined;
  const open = list
    ? (await db.select({ text: listItem.text }).from(listItem).where(and(eq(listItem.listId, list.id), eq(listItem.checked, false))))
        .map((i) => i.text)
    : [];
  return {
    id: c.id,
    weekStart: c.weekStart,
    list: list ? { id: list.id, name: list.name } : null,
    /** Whether the app can hold a real conversation; without AI it only picks up plain lists. */
    ai,
    members: people.map((p) => ({ userId: p.userId, name: p.name, answered: answered.has(p.userId) })),
    messages: messages.map((m) => ({
      id: m.id,
      authorId: m.authorId,
      authorName: m.authorId ? (names.get(m.authorId) ?? "Former member") : null,
      body: m.body,
      added: m.added,
      createdAt: m.createdAt,
    })),
    /** Staples this week's meals use, which the household confirms are stocked. */
    staples: {
      items: (await stapleCheck(db, viewer, c)).map((st) => ({ ...st, onList: open.some((text) => categoryKey(text) === st.key) })),
      checkedBy: c.staplesCheckedBy ? (names.get(c.staplesCheckedBy) ?? "Former member") : null,
      checkedAt: c.staplesCheckedAt,
    },
  };
}

function tell(people: { userId: string }[], message: LiveMessage) {
  notify(people.map((p) => p.userId), message);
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

/**
 * The check-in of the planning cycle `day` is in, started if it hasn't been
 * (unless `create` is false). `since` is when that cycle's first day began
 * for the person.
 */
export async function openCheckin(
  db: Db, viewer: Viewer, householdId: string, day: string, opts: { since?: Date; create: boolean },
): Promise<Checkin | null> {
  const { since, create } = opts;
  // An app from before cycles could start on other days sends a Monday: use the cycle that day is in.
  const cycle = await planCycleFor(db, householdId);
  const week = cycleStart(cycle, day);
  // The first person in a new cycle resets the lists for everyone, even just peeking from Home.
  const cycleList = await startCycle(
    db, viewer, householdId, week, since ?? new Date(`${week}T00:00:00Z`),
  );

  let row = await db.query.checkin.findFirst({
    where: and(eq(checkin.householdId, householdId), eq(checkin.weekStart, week)),
  });
  // The app peeks (create=0) to show a summary without starting the week's chat.
  if (!row && !create) return null;
  if (!row) {
    const list = cycleList ?? (await weeklyList(db, householdId, viewer.userId, week));
    const [created] = await db
      .insert(checkin)
      .values({ householdId, weekStart: week, listId: list.id })
      .onConflictDoNothing()
      .returning();
    if (created) {
      const people = await members(db, householdId);
      await db.insert(checkinMessage).values({
        checkinId: created.id,
        authorId: null,
        body:
          `What do we need this week? Tell me here and I'll put it on ${list.name}. ` +
          `Staples stay off the list, so check the ones this week's meals use are stocked too. ` +
          `Waiting to hear from ${listNames(people.map((p) => firstName(p.name)))}.`,
      });
      tell(people, { type: "checkin", id: created.id });
    }
    row = created ?? (await db.query.checkin.findFirst({
      where: and(eq(checkin.householdId, householdId), eq(checkin.weekStart, week)),
    }))!;
  }
  return row;
}

/** A member says something ({ body }) in the check-in, in the app or by text. */
export async function sayInCheckin(viewer: Viewer, id: string, message: unknown, images: AiImage[] = []) {
  if (!z.uuid().safeParse(id).success) return { error: "Not found", status: 404 } as const;
  const input = messageSchema.safeParse(message);
  // The AI can take many seconds, so no transaction is open while it thinks:
  // what it needs is read in a short one first, and its answer saved in another (see app.ts).
  const prep = await asUser(viewer.userId, async (db) => {
    const row = await db.query.checkin.findFirst({ where: eq(checkin.id, id) });
    if (!row || !viewer.memberships.has(row.householdId)) return { error: "Not found", status: 404 } as const;
    if (!input.success) return { error: "Write a message first", status: 400 } as const;
    const body = input.data.body;

    // The list may have been deleted or archived since the week started: pick or make another.
    let list = row.listId ? await db.query.shoppingList.findFirst({ where: eq(shoppingList.id, row.listId) }) : undefined;
    if (!list || list.archivedAt) {
      list = await weeklyList(db, row.householdId, viewer.userId, row.weekStart);
      await db.update(checkin).set({ listId: list.id }).where(eq(checkin.id, row.id));
    }

    const ai = await aiForHousehold(db, row.householdId, viewer.userId);
    if (!ai) return { row, list, body, ai, mine: [] as OwnItem[], context: null };
    const mine = await ownItems(db, { listId: list.id, userId: viewer.userId, since: row.createdAt, label: null });
    const others = await otherItems(db, list.id, new Set(mine.map((m) => m.itemId)));
    const history = await conversationWith(db, row.id, viewer.userId);
    return { row, list, body, ai, mine, context: { others, history } };
  });
  if ("error" in prep) return { error: prep.error, status: prep.status };
  const { row, list, body, ai, mine, context } = prep;

  let reply: Reply | null = null;
  if (ai && context) {
    try {
      reply = await converseWithAi(ai, { history: context.history, mine, others: context.others, message: body, images });
    } catch (e) {
      aiFailure(ai, "in the check-in", e);
    }
  }

  return asUser(viewer.userId, async (db) => {
    const usedRules = reply === null;
    let listed: string[] = [];
    if (!reply) {
      const extracted = body === PICTURE ? { items: [], nothingNeeded: false } : extractWithRules(body);
      const kept = await leaveOffListed(db, list.id, extracted.items);
      listed = kept.listed;
      reply = { say: "", add: kept.add, change: [], remove: [], nothingNeeded: extracted.nothingNeeded, recipes: [] };
    }

    const people = await members(db, row.householdId);
    const before = await db
      .selectDistinct({ authorId: checkinMessage.authorId })
      .from(checkinMessage)
      .where(eq(checkinMessage.checkinId, row.id));
    const answered = new Set([...before.map((b) => b.authorId), viewer.userId]);
    const waiting = people.filter((p) => !answered.has(p.userId)).map((p) => firstName(p.name));
    const wasWaiting = people.some((p) => p.userId === viewer.userId) && !before.some((b) => b.authorId === viewer.userId);
    const r = reply;

    const listChanged = await db.transaction(async (tx) => {
      const [said] = await tx.insert(checkinMessage).values({ checkinId: row.id, authorId: viewer.userId, body }).returning({ id: checkinMessage.id });
      const done = await applyReply(tx, { listId: list.id, listName: list.name, userId: viewer.userId, reply: r, mine, label: null });
      const changed = done.put.length > 0 || done.removed.length > 0;
      if (done.put.length > 0) {
        await tx.update(checkinMessage).set({ added: done.put }).where(eq(checkinMessage.id, said!.id));
      }

      const parts: string[] = done.summary ? [done.summary] : [];
      if (listed.length > 0) parts.push(alreadyListed(listed));
      if (r.say) parts.push(r.say);
      else if (r.nothingNeeded) parts.push("Got it, nothing for you this week.");
      else if (!changed && listed.length === 0) {
        parts.push(
          !usedRules
            ? "Got it."
            : images.length > 0
              ? "I couldn't look at your picture. Could you say it in words?"
            : ai
              ? `I couldn't find anything to add. Try something like "oat milk, 2 lemons".`
              : `I couldn't tell what to add from that. Without AI I only pick up plain lists, like "oat milk, 2 lemons".`,
        );
      }
      if (wasWaiting && (changed || r.nothingNeeded)) {
        if (waiting.length > 0) parts.push(`Still waiting to hear from ${listNames(waiting)}.`);
        else parts.push("That's everyone for this week.");
      }
      // Reply a moment after the member's message, so the two always sort in order.
      await tx.insert(checkinMessage).values({
        checkinId: row.id, authorId: null, body: parts.join(" "), createdAt: new Date(Date.now() + 1),
      });
      return changed;
    });

    tell(people, { type: "checkin", id: row.id });
    if (listChanged) tell(people, { type: "list", id: list.id });
    return { view: await view(db, viewer, row) };
  });
}

export const checkins = new Hono<AppEnv>()
  /**
   * This week's check-in for the viewer's household, started on first open.
   * `week` is the Monday of the week in the person's own time zone.
   */
  .get("/current", async (c) => {
    const { db, viewer } = c.var;
    const asked = weekSchema.safeParse(c.req.query("week"));
    if (!asked.success) return c.json({ error: "Give week as the first day of the planning cycle" }, 400);
    const householdId = [...viewer.memberships.keys()][0];
    if (!householdId) return c.json({ error: "Set up a household first" }, 404);
    const since = sinceSchema.safeParse(c.req.query("since"));
    const row = await openCheckin(db, viewer, householdId, asked.data, {
      since: since.success ? new Date(since.data) : undefined,
      create: c.req.query("create") !== "0",
    });
    if (!row) return c.json(null);
    return c.json(await view(db, viewer, row));
  })

  /**
   * A member says something. With AI, the app reads it as part of a conversation:
   * it adds, changes or takes off what this person asked for, answers questions
   * and asks a follow-up when that helps. Without AI, it only picks up plain lists.
   */
  .post("/:id/messages", async (c) => {
    const said = await sayInCheckin(c.var.viewer, c.req.param("id"), await c.req.json().catch(() => undefined));
    return "error" in said ? c.json({ error: said.error }, said.status) : c.json(said.view, 201);
  })

  /**
   * The answer to "are the staples for this week's meals stocked?": the ones
   * running low go on the week's list (unless they're on it already), and the
   * answer shows in the check-in for everyone. Anyone can answer, more than once.
   */
  .post("/:id/staples", async (c) => {
    const { db, viewer } = c.var;
    const id = c.req.param("id");
    if (!z.uuid().safeParse(id).success) return c.json({ error: "Not found" }, 404);
    const row = await db.query.checkin.findFirst({ where: eq(checkin.id, id) });
    if (!row || !viewer.memberships.has(row.householdId)) return c.json({ error: "Not found" }, 404);
    const input = checkStaplesSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!input.success) return c.json({ error: "Say which staples are running low" }, 400);

    let list = row.listId ? await db.query.shoppingList.findFirst({ where: eq(shoppingList.id, row.listId) }) : undefined;
    if (!list || list.archivedAt) {
      list = await weeklyList(db, row.householdId, viewer.userId, row.weekStart);
      await db.update(checkin).set({ listId: list.id }).where(eq(checkin.id, row.id));
    }
    const staples = await householdCategories(db, row.householdId);
    const low = [...new Set(input.data.low)].flatMap((key) => staples.filter((st) => st.key === key && st.category === "staple"));
    const onList = (await db.select({ text: listItem.text }).from(listItem).where(and(eq(listItem.listId, list.id), eq(listItem.checked, false))))
      .map((i) => i.text);
    const adding = low.filter((st) => !onList.some((text) => categoryKey(text) === st.key));
    const people = await members(db, row.householdId);
    const names = (items: { name: string }[]) => listNames(items.map((i) => i.name.toLowerCase()));

    const saved = await db.transaction(async (tx) => {
      if (adding.length > 0) {
        await tx.insert(listItem).values(adding.map((st) => ({ listId: list.id, text: st.name, addedBy: viewer.userId, source: "chat" as const })));
        await tx.update(shoppingList).set({ updatedAt: new Date() }).where(eq(shoppingList.id, list.id));
      }
      const body = low.length ? `Running low on ${names(low)}.` : "The staples for this week's meals are all stocked.";
      await tx.insert(checkinMessage).values({
        checkinId: row.id, authorId: viewer.userId, body,
        added: adding.map((st) => ({ text: st.name, quantity: null, unit: null })),
      });
      const already = low.filter((st) => !adding.includes(st));
      // "Weekly groceries", not "Weekly groceries · 14–20 Dec": it's this week's list.
      const listName = withoutCycleSpan(list.name);
      const reply = [
        adding.length ? `Put ${names(adding)} on ${listName}.` : null,
        already.length ? `${names(already).replace(/^./, (ch) => ch.toUpperCase())} ${already.length > 1 ? "are" : "is"} on ${listName} already.` : null,
        low.length ? null : "Thanks, nothing to add.",
      ].filter(Boolean).join(" ");
      await tx.insert(checkinMessage).values({ checkinId: row.id, authorId: null, body: reply, createdAt: new Date(Date.now() + 1) });
      const [updated] = await tx
        .update(checkin)
        .set({ staplesCheckedBy: viewer.userId, staplesCheckedAt: new Date() })
        .where(eq(checkin.id, row.id))
        .returning();
      return updated!;
    });

    tell(people, { type: "checkin", id: row.id });
    if (adding.length > 0) tell(people, { type: "list", id: list.id });
    return c.json(await view(db, viewer, saved), 201);
  });
