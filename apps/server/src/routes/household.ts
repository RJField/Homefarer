import { ALL_MEAL_TIMES, DEFAULT_PLAN_CYCLE, mealChoreSettingsSchema, mealTimesSchema, planCycleSchema, recipeLanguageSchema } from "@homefarer/shared";
import { and, arrayContains, eq, gte, inArray, or, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";

/** Any of the settings; what isn't given stays as it was. */
const settingsSchema = z
  .object({
    aiEnabled: z.boolean().optional(),
    aiRecipes: z.boolean().optional(),
    recipeLanguage: recipeLanguageSchema.optional(),
    mealTimes: mealTimesSchema.optional(),
    mealChores: mealChoreSettingsSchema.optional(),
    planCycle: planCycleSchema.optional(),
  })
  .refine((s) => Object.values(s).some((v) => v !== undefined));

import { viewersOf } from "../access";
import type { AppEnv } from "../app";
import { background, calendarAccessLost, choreChanged } from "../calendar/sync";
import { ensureMealChores, mealChoresFor } from "../chores/meal-chores";
import type { Db } from "../db";
import { systemDb } from "../db/request";
import { chat, chatMember, chore, choreAssignment, householdEvent, householdSetting, itemShare, mealPlanEntry, member, recipe, shoppingList } from "../db/schema";
import { notify } from "../live";
import { translateStaples } from "./ingredients";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/** The shareable tables, with the item type their shares are filed under. */
const SHAREABLE = [
  { type: "shopping_list", table: shoppingList },
  { type: "recipe", table: recipe },
  { type: "meal_plan", table: mealPlanEntry },
  { type: "event", table: householdEvent },
] as const;

/**
 * What the removed person had in the household. Anything the household owner
 * could already see stays with the family, now owned by the owner. Anything
 * else (private, or shared only with picked people who don't include the
 * owner) goes back to the removed person, private. Nobody ends up seeing
 * something they couldn't see before.
 */
export async function handOver(tx: Tx, householdId: string, removedId: string, ownerId: string) {
  for (const { type, table } of SHAREABLE) {
    const theirs = await tx
      .select({ id: table.id, visibility: table.visibility })
      .from(table)
      .where(and(eq(table.ownerId, removedId), eq(table.householdId, householdId)));

    if (theirs.length > 0) {
      const ids = theirs.map((r) => r.id);
      const ownerShares = await tx
        .select({ itemId: itemShare.itemId })
        .from(itemShare)
        .where(and(eq(itemShare.itemType, type), eq(itemShare.userId, ownerId), inArray(itemShare.itemId, ids)));
      const sharedWithOwner = new Set(ownerShares.map((s) => s.itemId));
      const keep = theirs.filter((r) => r.visibility === "household" || (r.visibility === "members" && sharedWithOwner.has(r.id))).map((r) => r.id);
      const back = ids.filter((id) => !keep.includes(id));

      if (keep.length > 0) {
        await tx.update(table).set({ ownerId }).where(inArray(table.id, keep));
        // The owner owns these now, so they no longer need to be on the share list.
        await tx.delete(itemShare).where(and(eq(itemShare.itemType, type), eq(itemShare.userId, ownerId), inArray(itemShare.itemId, keep)));
      }
      if (back.length > 0) {
        await tx.update(table).set({ householdId: null, visibility: "private" }).where(inArray(table.id, back));
        await tx.delete(itemShare).where(and(eq(itemShare.itemType, type), inArray(itemShare.itemId, back)));
      }
    }

    // Take them off the share lists of the family's things.
    const familyItems = tx.select({ id: table.id }).from(table).where(eq(table.householdId, householdId));
    await tx.delete(itemShare).where(and(eq(itemShare.itemType, type), eq(itemShare.userId, removedId), inArray(itemShare.itemId, familyItems)));
  }

  // They come off the household's chores: anyone sharing one keeps it, and one that was only theirs waits for
  // someone else to be picked. Times they'd taken on go back to the usual people when they did them alone.
  const householdChores = tx.select({ id: chore.id }).from(chore).where(eq(chore.householdId, householdId));
  const tookOn = await tx
    .delete(choreAssignment)
    .where(and(sql`${choreAssignment.assigneeIds} = ARRAY[${removedId}]::text[]`, inArray(choreAssignment.choreId, householdChores)))
    .returning({ choreId: choreAssignment.choreId, day: choreAssignment.day });
  const sharedTimes = await tx
    .update(choreAssignment)
    .set({ assigneeIds: sql`array_remove(${choreAssignment.assigneeIds}, ${removedId})` })
    .where(and(arrayContains(choreAssignment.assigneeIds, [removedId]), inArray(choreAssignment.choreId, householdChores)))
    .returning({ choreId: choreAssignment.choreId, day: choreAssignment.day });
  await tx
    .update(chore)
    .set({ assigneeIds: sql`array_remove(${chore.assigneeIds}, ${removedId})` })
    .where(and(eq(chore.householdId, householdId), arrayContains(chore.assigneeIds, [removedId])));

  const chats = tx.select({ id: chat.id }).from(chat).where(eq(chat.householdId, householdId));
  await tx.delete(chatMember).where(and(eq(chatMember.userId, removedId), inArray(chatMember.chatId, chats)));
  await tx.delete(member).where(and(eq(member.organizationId, householdId), eq(member.userId, removedId)));
  return [...tookOn, ...sharedTimes];
}

/** Meals, family events and chores in the household that may be in someone's Google calendar, with who sees them now. */
export async function calendarItems(db: Db, householdId: string) {
  const since = new Date();
  since.setUTCDate(since.getUTCDate() - 7);
  const from = since.toISOString().slice(0, 10);
  const [meals, events, chores] = await Promise.all([
    db.select().from(mealPlanEntry).where(and(eq(mealPlanEntry.householdId, householdId), gte(mealPlanEntry.day, from))),
    db
      .select()
      .from(householdEvent)
      .where(and(eq(householdEvent.householdId, householdId), or(gte(householdEvent.day, from), gte(householdEvent.endDay, from)))),
    db.select({ id: chore.id, assigneeIds: chore.assigneeIds }).from(chore).where(eq(chore.householdId, householdId)),
  ]);
  return {
    meals: await Promise.all(meals.map(async (m) => ({ id: m.id, viewers: await viewersOf(db, "meal_plan", m) }))),
    events: await Promise.all(events.map(async (e) => ({ id: e.id, viewers: await viewersOf(db, "event", e) }))),
    chores: chores.map((c) => ({ id: c.id, viewers: c.assigneeIds })),
  };
}

/**
 * The household's people. The owner is the one family admin: only they
 * invite, add pets, remove someone and change household settings. Everyone
 * else sees them.
 */
export const household = new Hono<AppEnv>().delete("/:householdId/members/:userId", async (c) => {
  const { viewer } = c.var;
  const householdId = c.req.param("householdId");
  const userId = c.req.param("userId");

  const role = viewer.memberships.get(householdId);
  if (!role) return c.json({ error: "Not found" }, 404);
  if (role !== "owner") return c.json({ error: "Only the adult who runs the household can remove people" }, 403);
  if (userId === viewer.userId) return c.json({ error: "You can't remove yourself" }, 400);

  // The removal and the hand-over touch other people's rows, so they run as
  // the server, in one transaction, after the owner check above.
  const result = await systemDb.transaction(async (tx) => {
    const [target] = await tx
      .select({ userId: member.userId })
      .from(member)
      .where(and(eq(member.organizationId, householdId), eq(member.userId, userId)));
    if (!target) return null;
    const before = await calendarItems(tx as unknown as Db, householdId);
    const tookOn = await handOver(tx, householdId, userId, viewer.userId);
    const remaining = await tx.select({ userId: member.userId }).from(member).where(eq(member.organizationId, householdId));
    return { before, tookOn, remaining: remaining.map((m) => m.userId) };
  });
  if (!result) return c.json({ error: "Not found" }, 404);

  calendarAccessLost(result.before);
  // Times they'd taken on leave their calendar; the usual person gets those days back.
  const tookOnChores = [...new Set(result.tookOn.map((t) => t.choreId))];
  if (tookOnChores.length > 0) {
    const rows = await systemDb.select().from(chore).where(inArray(chore.id, tookOnChores));
    for (const row of rows) {
      choreChanged(row, { people: [userId], days: result.tookOn.filter((t) => t.choreId === row.id).map((t) => t.day) });
    }
  }
  // Everyone's screens change: the member list, and what the removed person sees.
  notify([...result.remaining, userId], { type: "household" });
  return c.body(null, 204);
})
  /** Household settings. Only the owner changes them; everyone sees them in /api/me. */
  .put("/:householdId/settings", async (c) => {
    const { db, viewer } = c.var;
    const householdId = c.req.param("householdId");
    const role = viewer.memberships.get(householdId);
    if (!role) return c.json({ error: "Not found" }, 404);
    if (role !== "owner") return c.json({ error: "Only the adult who runs the household can change household settings" }, 403);
    const input = settingsSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!input.success) return c.json({ error: "Say whether AI is on, which language recipes are imported in, which meals to plan, which meal chores to make, or when planning starts over" }, 400);
    const { aiEnabled, aiRecipes, recipeLanguage, mealTimes, mealChores, planCycle } = input.data;
    const changes = {
      ...(aiEnabled === undefined ? {} : { aiEnabled }),
      ...(aiRecipes === undefined ? {} : { aiRecipes }),
      ...(recipeLanguage === undefined ? {} : { recipeLanguage }),
      ...(mealTimes === undefined ? {} : { mealTimes }),
      ...(mealChores === undefined ? {} : { mealChores }),
      ...(planCycle === undefined ? {} : { planCycle }),
      updatedBy: viewer.userId,
    };
    const [before] = await db.select({ recipeLanguage: householdSetting.recipeLanguage }).from(householdSetting).where(eq(householdSetting.householdId, householdId));
    const [saved] = await db
      .insert(householdSetting)
      .values({ householdId, ...changes })
      .onConflictDoUpdate({ target: householdSetting.householdId, set: { ...changes, updatedAt: new Date() } })
      .returning();
    const people = await db.select({ userId: member.userId }).from(member).where(eq(member.organizationId, householdId));
    notify(people.map((p) => p.userId), { type: "household" });
    if (recipeLanguage !== undefined && recipeLanguage !== (before?.recipeLanguage ?? null)) {
      // The base staples follow the recipe language, so they match the recipes imported from now on.
      await translateStaples(db, householdId, viewer.userId, before?.recipeLanguage ?? null, recipeLanguage);
    }
    if (mealChores) {
      // Upcoming meals get or lose their cooking and clean-up chores.
      const from = new Date().toISOString().slice(0, 10);
      const to = new Date(Date.now() + 62 * 86_400_000).toISOString().slice(0, 10);
      background(() => ensureMealChores(householdId, from, to));
    }
    return c.json({
      aiEnabled: saved!.aiEnabled,
      aiRecipes: saved!.aiRecipes,
      recipeLanguage: saved!.recipeLanguage,
      mealTimes: saved!.mealTimes ?? ALL_MEAL_TIMES,
      mealChores: saved!.mealChores ?? (await mealChoresFor(db, householdId)),
      planCycle: saved!.planCycle ?? DEFAULT_PLAN_CYCLE,
    });
  });
