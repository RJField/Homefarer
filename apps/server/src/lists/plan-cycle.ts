import { cycleStart, hasCycleSpan, type PlanCycle, withCycleSpan, withoutCycleSpan } from "@homefarer/shared";
import { and, desc, eq, gt, gte, isNotNull, isNull, lt, or, type SQL } from "drizzle-orm";

import { viewersOf } from "../access";
import { planCycleFor } from "../ai/household";
import type { AppEnv } from "../app";
import type { Db } from "../db";
import { checkin, listItem, listItemContribution, mealPlanEntry, planCycleReset, shoppingList, shoppingTrip } from "../db/schema";
import { notify } from "../live";

type Viewer = AppEnv["Variables"]["viewer"];
type ListRow = typeof shoppingList.$inferSelect;

function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** The list the household's current planning cycle started, when it started a new one. */
export async function currentCycleList(db: Db, householdId: string): Promise<string | null> {
  const [row] = await db
    .select({ listId: planCycleReset.listId })
    .from(planCycleReset)
    .where(and(eq(planCycleReset.householdId, householdId), isNotNull(planCycleReset.listId)))
    .orderBy(desc(planCycleReset.cycleStart))
    .limit(1);
  return row?.listId ?? null;
}

/**
 * The household's list for the week: its most recently used shared list that
 * isn't archived, or a new one named for the days of the cycle starting on `start`.
 */
export async function weeklyList(db: Db, householdId: string, ownerId: string, start: string) {
  const [existing] = await db
    .select()
    .from(shoppingList)
    .where(and(eq(shoppingList.householdId, householdId), eq(shoppingList.visibility, "household"), isNull(shoppingList.archivedAt)))
    .orderBy(desc(shoppingList.updatedAt))
    .limit(1);
  if (existing) return existing;
  const [created] = await db
    .insert(shoppingList)
    .values({ name: await weeklyListName(db, householdId, start), kind: "household", householdId, visibility: "household", ownerId })
    .returning();
  return created!;
}

/** "Weekly groceries · 14–20 Dec": a new household grocery list, named for the days of the cycle `day` is in. */
export async function weeklyListName(db: Db, householdId: string, day: string): Promise<string> {
  const cycle = await planCycleFor(db, householdId);
  return withCycleSpan("Weekly groceries", cycle, cycleStart(cycle, day));
}

/** The grocery list the last cycle's check-in used, if it's still there. */
async function lastCycleList(db: Db, householdId: string, start: string): Promise<ListRow | undefined> {
  const [last] = await db
    .select({ list: shoppingList })
    .from(checkin)
    .innerJoin(shoppingList, eq(shoppingList.id, checkin.listId))
    .where(and(eq(checkin.householdId, householdId), lt(checkin.weekStart, start)))
    .orderBy(desc(checkin.weekStart))
    .limit(1);
  return last?.list;
}

/**
 * Before ticked lines are cleared away, notes on each meal (from `start` on,
 * when given) what was bought for it. A family that shops on Sunday for the week from
 * Monday has a new cycle in between, and the app still needs to know then
 * that the week's meals have been shopped for.
 */
export async function keepBought(db: Db, clearing: SQL, start?: string): Promise<void> {
  const parts = await db
    .select({
      meal: mealPlanEntry,
      text: listItem.text,
      quantity: listItemContribution.quantity,
      unit: listItemContribution.unit,
    })
    .from(listItemContribution)
    .innerJoin(listItem, eq(listItem.id, listItemContribution.listItemId))
    .innerJoin(mealPlanEntry, eq(mealPlanEntry.id, listItemContribution.mealPlanEntryId))
    .where(and(clearing, start === undefined ? undefined : gte(mealPlanEntry.day, start)));
  const bought = new Map<string, typeof mealPlanEntry.$inferSelect["bought"]>();
  for (const { meal, ...g } of parts) bought.set(meal.id, [...(bought.get(meal.id) ?? meal.bought), g]);
  for (const [id, groceries] of bought) {
    await db.update(mealPlanEntry).set({ bought: groceries }).where(eq(mealPlanEntry.id, id));
  }
}

/**
 * Starts the household's new planning cycle, once: the first person to open
 * the app in it does this for everyone. What happens to the grocery lists
 * follows the household's setting:
 *
 * - "same": the lists carry on, and everything ticked off before the cycle
 *   started is cleared away, so the basket starts empty.
 * - "fresh": the last cycle's list stays as a record of what was bought, and
 *   a new list takes over everything still to buy, along with the upcoming
 *   meals that were on the old one. Other shared lists are cleared as above.
 *
 * `since` is when the cycle started for the person (their midnight). A list
 * someone is shopping from right now keeps what they ticked on this trip, and
 * a list mid-trip isn't swapped out under the shopper.
 *
 * Returns the list this cycle's check-in uses, or null to pick as usual.
 */
export async function startCycle(
  db: Db,
  viewer: Viewer,
  householdId: string,
  start: string,
  since: Date,
): Promise<ListRow | null> {
  const done = await db.query.planCycleReset.findFirst({
    where: and(eq(planCycleReset.householdId, householdId), eq(planCycleReset.cycleStart, start)),
  });
  if (done) return done.listId ? ((await db.query.shoppingList.findFirst({ where: eq(shoppingList.id, done.listId) })) ?? null) : null;
  // An app still showing an old cycle doesn't reset anything.
  const later = await db.query.planCycleReset.findFirst({
    where: and(eq(planCycleReset.householdId, householdId), gt(planCycleReset.cycleStart, start)),
  });
  if (later) return null;
  const cycle: PlanCycle = await planCycleFor(db, householdId);
  if (cycleStart(cycle, start) !== start) return null;

  const [claimed] = await db
    .insert(planCycleReset)
    .values({ householdId, cycleStart: start, resetBy: viewer.userId })
    .onConflictDoNothing()
    .returning();
  if (!claimed) return null; // Someone else got there first.

  const cutoff = since.getTime() < Date.now() ? since : new Date();
  // Archived lists are a record of what was bought, so their basket stays as it was.
  const shared = await db
    .select()
    .from(shoppingList)
    .where(and(eq(shoppingList.householdId, householdId), eq(shoppingList.visibility, "household"), isNull(shoppingList.archivedAt)));
  const trips = await db
    .select({ listIds: shoppingTrip.listIds, startedAt: shoppingTrip.startedAt })
    .from(shoppingTrip)
    .where(and(eq(shoppingTrip.householdId, householdId), isNull(shoppingTrip.endedAt)));
  const tripStart = (listId: string) =>
    trips.filter((t) => t.listIds.includes(listId)).reduce<Date | null>((at, t) => (!at || t.startedAt < at ? t.startedAt : at), null);

  const changed = new Set<string>();
  let cycleList: ListRow | null = null;

  const last = cycle.list === "fresh" ? await lastCycleList(db, householdId, start) : undefined;
  if (last && !tripStart(last.id)) {
    const base = withoutCycleSpan(last.name);
    const [made] = await db
      .insert(shoppingList)
      .values({ name: withCycleSpan(base, cycle, start), kind: last.kind, householdId, visibility: "household", ownerId: viewer.userId })
      .returning();
    cycleList = made!;
    // Everything not yet bought moves over, with where it came from.
    await db.update(listItem).set({ listId: made!.id }).where(and(eq(listItem.listId, last.id), eq(listItem.checked, false)));
    // Upcoming meals now count as on the new list.
    await db
      .update(mealPlanEntry)
      .set({ listId: made!.id })
      .where(and(eq(mealPlanEntry.listId, last.id), gte(mealPlanEntry.day, start)));
    const [bought] = await db.select({ id: listItem.id }).from(listItem).where(eq(listItem.listId, last.id)).limit(1);
    if (bought) {
      // What was bought stays, named for the cycle it was for.
      const [lastStart] = await db
        .select({ day: checkin.weekStart })
        .from(checkin)
        .where(and(eq(checkin.householdId, householdId), eq(checkin.listId, last.id)))
        .orderBy(desc(checkin.weekStart))
        .limit(1);
      const from = lastStart?.day ?? addDays(start, -7 * cycle.weeks);
      await db.update(shoppingList).set({ name: withCycleSpan(base, cycle, from), updatedAt: last.updatedAt }).where(eq(shoppingList.id, last.id));
      changed.add(last.id);
    } else {
      await db.delete(shoppingList).where(eq(shoppingList.id, last.id));
    }
    await db.update(planCycleReset).set({ listId: made!.id }).where(
      and(eq(planCycleReset.householdId, householdId), eq(planCycleReset.cycleStart, start)),
    );
    notify(await viewersOf(db, "shopping_list", made!), { type: "list", id: made!.id });
  }

  // The basket starts empty: what was ticked off before the cycle began is cleared.
  for (const list of shared) {
    if (list.id === last?.id && cycleList) continue;
    // A list named for last cycle's days carries on under this cycle's.
    if (hasCycleSpan(list.name)) {
      const name = withCycleSpan(list.name, cycle, start);
      if (name !== list.name) {
        await db.update(shoppingList).set({ name, updatedAt: list.updatedAt }).where(eq(shoppingList.id, list.id));
        changed.add(list.id);
      }
    }
    const trip = tripStart(list.id);
    const before = trip && trip < cutoff ? trip : cutoff;
    const clearing = and(eq(listItem.listId, list.id), eq(listItem.checked, true), or(lt(listItem.checkedAt, before), isNull(listItem.checkedAt)))!;
    await keepBought(db, clearing, start);
    const gone = await db
      .delete(listItem)
      .where(clearing)
      .returning({ id: listItem.id });
    if (gone.length > 0) changed.add(list.id);
  }
  for (const list of shared) {
    if (changed.has(list.id)) notify(await viewersOf(db, "shopping_list", list), { type: "list", id: list.id });
  }
  return cycleList;
}
