import { daySchema, ingredientKey, type HouseholdInsights } from "@homefarer/shared";
import { and, eq, gte, inArray, isNull, lt, lte, or, type SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { Hono } from "hono";
import { z } from "zod";

import { visibleTo } from "../access";
import type { AppEnv } from "../app";
import { chore, choreAssignment, choreDay, listItem, mealPlanEntry, member, recipe, shoppingList, shoppingTrip } from "../db/schema";

/**
 * GET /api/insights?household=<id>&to=YYYY-MM-DD&weeks=12: what the household
 * has been up to, for the Insights screen. Counted from the household's own
 * data, and only what the viewer can see: private lists and meals of other
 * people never count (the visibility rules apply, and row-level security
 * behind them). Nothing here is stored; it's worked out on each request.
 */

const querySchema = z.object({
  household: z.string().min(1).optional(),
  to: daySchema.optional(),
  weeks: z.coerce.number().int().min(1).max(52).default(12),
});

const dayMs = 86_400_000;
const toDate = (day: string) => new Date(`${day}T00:00:00Z`);
const toDay = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (day: string, n: number) => toDay(new Date(toDate(day).getTime() + n * dayMs));
/** 0 Monday … 6 Sunday. */
const weekday = (d: Date) => (d.getUTCDay() + 6) % 7;
const mondayOf = (day: string) => addDays(day, -weekday(toDate(day)));

export const insights = new Hono<AppEnv>().get("/", async (c) => {
  const { db, viewer } = c.var;
  const query = querySchema.safeParse(c.req.query());
  if (!query.success) return c.json({ error: "That isn't a period we can show" }, 400);
  const householdId = query.data.household ?? [...viewer.memberships.keys()][0];
  if (!householdId || !viewer.memberships.has(householdId)) return c.json({ error: "Insights need a household" }, 404);

  const to = query.data.to ?? toDay(new Date());
  const from = mondayOf(addDays(to, -7 * (query.data.weeks - 1)));
  const start = toDate(from);
  const end = new Date(toDate(to).getTime() + dayMs);
  const between = (d: Date | null) => d !== null && d >= start && d < end;
  // The household's things, and the viewer's own private ones: those are kept
  // without a household (addMeal, list and recipe sharing), so matching on the
  // household alone left out every meal, list and recipe someone kept to themselves.
  const inHousehold = (t: { householdId: PgColumn; ownerId: PgColumn }): SQL =>
    or(eq(t.householdId, householdId), and(isNull(t.householdId), eq(t.ownerId, viewer.userId)))!;

  const [members, meals, recipesAdded, items, trips, done] = await Promise.all([
    db.select({ userId: member.userId }).from(member).where(eq(member.organizationId, householdId)),
    db
      .select({ id: mealPlanEntry.id, day: mealPlanEntry.day, slot: mealPlanEntry.slot, recipeId: mealPlanEntry.recipeId, title: mealPlanEntry.title, ownerId: mealPlanEntry.ownerId })
      .from(mealPlanEntry)
      .where(and(
        inHousehold(mealPlanEntry), gte(mealPlanEntry.day, from), lte(mealPlanEntry.day, to),
        visibleTo(db, viewer, "meal_plan", mealPlanEntry),
      )),
    db
      .select({ id: recipe.id })
      .from(recipe)
      .where(and(inHousehold(recipe), gte(recipe.createdAt, start), lt(recipe.createdAt, end), visibleTo(db, viewer, "recipe", recipe))),
    db
      .select({
        text: listItem.text, source: listItem.source, addedBy: listItem.addedBy, createdAt: listItem.createdAt,
        checked: listItem.checked, checkedBy: listItem.checkedBy, checkedAt: listItem.checkedAt,
      })
      .from(listItem)
      .innerJoin(shoppingList, eq(shoppingList.id, listItem.listId))
      .where(and(
        inHousehold(shoppingList),
        visibleTo(db, viewer, "shopping_list", shoppingList),
        or(gte(listItem.createdAt, start), gte(listItem.checkedAt, start)),
      )),
    db
      .select({ shopperId: shoppingTrip.shopperId, startedAt: shoppingTrip.startedAt, endedAt: shoppingTrip.endedAt })
      .from(shoppingTrip)
      .where(and(eq(shoppingTrip.householdId, householdId), gte(shoppingTrip.startedAt, start))),
    db
      .select({ day: choreDay.day, by: choreDay.statusBy })
      .from(choreDay)
      .innerJoin(chore, eq(chore.id, choreDay.choreId))
      .where(and(eq(chore.householdId, householdId), eq(choreDay.status, "done"), gte(choreDay.day, from), lte(choreDay.day, to))),
  ]);

  // Who cooked each meal: its cook chore's people (each gets the credit), else whoever planned it.
  const cooks = new Map<string, string[]>();
  if (meals.length > 0) {
    const mealIds = meals.map((m) => m.id);
    const cookChores = await db
      .select({ id: chore.id, mealId: chore.mealId, day: chore.startDay, assigneeIds: chore.assigneeIds })
      .from(chore)
      .where(and(eq(chore.householdId, householdId), inArray(chore.mealId, mealIds), eq(chore.mealRole, "cook")));
    const handedOn = cookChores.length
      ? await db
          .select({ choreId: choreAssignment.choreId, day: choreAssignment.day, assigneeIds: choreAssignment.assigneeIds })
          .from(choreAssignment)
          .where(inArray(choreAssignment.choreId, cookChores.map((ch) => ch.id)))
      : [];
    for (const ch of cookChores) {
      const swap = handedOn.find((a) => a.choreId === ch.id && a.day === ch.day);
      cooks.set(ch.mealId!, swap ? swap.assigneeIds : ch.assigneeIds);
    }
  }

  const people = new Map(
    members.map((m) => [m.userId, { userId: m.userId, mealsCooked: 0, itemsAdded: 0, itemsTicked: 0, trips: 0, choresDone: 0 }]),
  );
  const credit = (userId: string | null | undefined, field: "mealsCooked" | "itemsAdded" | "itemsTicked" | "trips" | "choresDone") => {
    const p = userId ? people.get(userId) : undefined;
    if (p) p[field]++;
  };

  const weekCount = Math.round((toDate(mondayOf(to)).getTime() - start.getTime()) / (7 * dayMs)) + 1;
  const weeks = Array.from({ length: weekCount }, (_, i) => ({ week: addDays(from, 7 * i), meals: 0, itemsTicked: 0, choresDone: 0, trips: 0 }));
  const weekOf = (day: string) => weeks[Math.floor((toDate(day).getTime() - start.getTime()) / (7 * dayMs))];

  // Meals
  const recipeTimes = new Map<string, { recipeId: string | null; title: string; times: number }>();
  const slots = { breakfast: 0, lunch: 0, dinner: 0 };
  for (const m of meals) {
    slots[m.slot]++;
    const w = weekOf(m.day);
    if (w) w.meals++;
    for (const cook of cooks.get(m.id) ?? [m.ownerId]) credit(cook, "mealsCooked");
    const key = m.recipeId ?? `title:${m.title.trim().toLowerCase()}`;
    const entry = recipeTimes.get(key) ?? { recipeId: m.recipeId, title: m.title, times: 0 };
    entry.times++;
    recipeTimes.set(key, entry);
  }

  // Shopping lists
  let itemsAdded = 0;
  let itemsTicked = 0;
  const itemNames = new Map<string, { names: Map<string, number>; times: number }>();
  const sources = { manual: 0, recipe: 0, meal_plan: 0, chat: 0 };
  for (const it of items) {
    if (between(it.createdAt)) {
      itemsAdded++;
      sources[it.source]++;
      credit(it.addedBy, "itemsAdded");
      const key = ingredientKey(it.text);
      if (key) {
        const entry = itemNames.get(key) ?? { names: new Map<string, number>(), times: 0 };
        entry.times++;
        const name = it.text.trim().toLowerCase();
        entry.names.set(name, (entry.names.get(name) ?? 0) + 1);
        itemNames.set(key, entry);
      }
    }
    if (it.checked && between(it.checkedAt)) {
      itemsTicked++;
      credit(it.checkedBy, "itemsTicked");
      const w = weekOf(toDay(it.checkedAt!));
      if (w) w.itemsTicked++;
    }
  }

  // Trips
  const tripDays = [0, 0, 0, 0, 0, 0, 0];
  const tripLengths: number[] = [];
  const countedTrips = trips.filter((t) => between(t.startedAt));
  for (const t of countedTrips) {
    tripDays[weekday(t.startedAt)]!++;
    credit(t.shopperId, "trips");
    const w = weekOf(toDay(t.startedAt));
    if (w) w.trips++;
    if (t.endedAt) tripLengths.push((t.endedAt.getTime() - t.startedAt.getTime()) / 60_000);
  }

  // Chores
  for (const d of done) {
    credit(d.by, "choresDone");
    const w = weekOf(d.day);
    if (w) w.choresDone++;
  }

  const body: HouseholdInsights = {
    householdId,
    from,
    to,
    totals: {
      mealsPlanned: meals.length,
      recipesCooked: new Set(meals.map((m) => m.recipeId).filter(Boolean)).size,
      recipesAdded: recipesAdded.length,
      itemsAdded,
      itemsTicked,
      trips: countedTrips.length,
      tripMinutes: tripLengths.length ? Math.round(tripLengths.reduce((a, b) => a + b, 0) / tripLengths.length) : null,
      choresDone: done.length,
    },
    weeks,
    topRecipes: [...recipeTimes.values()].sort((a, b) => b.times - a.times || a.title.localeCompare(b.title)).slice(0, 8),
    topItems: [...itemNames.values()]
      .map((e) => ({ name: [...e.names.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]![0], times: e.times }))
      .sort((a, b) => b.times - a.times || a.name.localeCompare(b.name))
      .slice(0, 10),
    slots: (["breakfast", "lunch", "dinner"] as const).map((slot) => ({ slot, meals: slots[slot] })),
    itemSources: (["manual", "recipe", "meal_plan", "chat"] as const).map((source) => ({ source, items: sources[source] })),
    tripDays,
    people: [...people.values()],
  };
  return c.json(body);
});
