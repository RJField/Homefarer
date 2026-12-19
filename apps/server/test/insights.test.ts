import type { HouseholdInsights } from "@homefarer/shared";
import { beforeAll, describe, expect, it } from "vitest";

import { db } from "../src/db";
import { chat, chore, choreDay, listItem, mealPlanEntry, recipe, shoppingList, shoppingTrip } from "../src/db/schema";
import { household, signUp, type TestUser } from "./helpers";

let robin: TestUser, sam: TestUser, eve: TestUser;
let home: string;

// 2026-12-14 is a Monday; the period is the two weeks to Sunday 2026-12-20.
const TO = "2026-12-20";
const get = async (who: TestUser, query = `to=${TO}&weeks=2`) => {
  const res = await who.request(`/api/insights?${query}`);
  return { status: res.status, body: (await res.json()) as HouseholdInsights };
};

beforeAll(async () => {
  [robin, sam, eve] = await Promise.all([signUp("Robin"), signUp("Sam"), signUp("Eve")]);
  home = await household([[robin, "owner"], [sam, "adult"]]);
  await household([[eve, "owner"]]);

  const [soup] = await db
    .insert(recipe)
    .values({ title: "Soup", ownerId: robin.id, householdId: home, visibility: "household", createdAt: new Date("2026-12-08T10:00:00Z") })
    .returning();
  await db.insert(mealPlanEntry).values([
    { day: "2026-12-08", slot: "dinner", recipeId: soup!.id, title: "Soup", servings: 4, ownerId: robin.id, householdId: home, visibility: "household" },
    { day: "2026-12-16", slot: "dinner", recipeId: soup!.id, title: "Soup", servings: 4, ownerId: sam.id, householdId: home, visibility: "household" },
    { day: "2026-12-17", slot: "lunch", title: "Leftovers", servings: 2, ownerId: sam.id, householdId: home, visibility: "household" },
    // Sam's private meal, kept without a household as the app stores it: Robin's insights don't count it, Sam's do.
    { day: "2026-12-18", slot: "lunch", title: "Secret cake", servings: 1, ownerId: sam.id, householdId: null, visibility: "private" },
    // Outside the period.
    { day: "2026-11-01", slot: "dinner", title: "Old", servings: 4, ownerId: robin.id, householdId: home, visibility: "household" },
  ]);

  const [list] = await db.insert(shoppingList).values({ name: "Groceries", kind: "household", ownerId: robin.id, householdId: home, visibility: "household" }).returning();
  const [secret] = await db.insert(shoppingList).values({ name: "Gifts", ownerId: sam.id, householdId: null, visibility: "private" }).returning();
  await db.insert(recipe).values({ title: "Sam's own", ownerId: sam.id, householdId: null, visibility: "private", createdAt: new Date("2026-12-09T10:00:00Z") });
  const at = new Date("2026-12-15T09:00:00Z");
  await db.insert(listItem).values([
    { listId: list!.id, text: "Milk", addedBy: robin.id, createdAt: at, checked: true, checkedBy: sam.id, checkedAt: at },
    { listId: list!.id, text: "milk", addedBy: sam.id, createdAt: at, source: "chat" },
    { listId: list!.id, text: "Tomatoes", addedBy: robin.id, createdAt: at, source: "recipe" },
    { listId: secret!.id, text: "Necklace", addedBy: sam.id, createdAt: at },
  ]);

  const [tripChat] = await db.insert(chat).values({ householdId: home, kind: "trip" }).returning();
  await db.insert(shoppingTrip).values({
    householdId: home, shopperId: sam.id, chatId: tripChat!.id, listIds: [list!.id],
    // A Tuesday, 40 minutes.
    startedAt: new Date("2026-12-15T17:00:00Z"), endedAt: new Date("2026-12-15T17:40:00Z"),
  });

  const [bins] = await db.insert(chore).values({ householdId: home, title: "Bins", startDay: "2026-12-01", assigneeIds: [robin.id] }).returning();
  await db.insert(choreDay).values([
    { choreId: bins!.id, day: "2026-12-08", status: "done", statusBy: robin.id, statusAt: new Date() },
    { choreId: bins!.id, day: "2026-12-15", status: "done", statusBy: robin.id, statusAt: new Date() },
    { choreId: bins!.id, day: "2026-12-16", status: "skipped", statusBy: robin.id, statusAt: new Date() },
  ]);
});

describe("household insights", () => {
  it("counts what the household did, week by week, with each person's part", async () => {
    const { status, body } = await get(robin);
    expect(status).toBe(200);
    expect(body.from).toBe("2026-12-07");
    expect(body.totals).toEqual({
      mealsPlanned: 3, recipesCooked: 1, recipesAdded: 1, itemsAdded: 3, itemsTicked: 1, trips: 1, tripMinutes: 40, choresDone: 2,
    });
    expect(body.weeks).toEqual([
      { week: "2026-12-07", meals: 1, itemsTicked: 0, choresDone: 1, trips: 0 },
      { week: "2026-12-14", meals: 2, itemsTicked: 1, choresDone: 1, trips: 1 },
    ]);
    expect(body.topRecipes[0]).toMatchObject({ title: "Soup", times: 2 });
    // "Milk" and "milk" are the same thing.
    expect(body.topItems[0]).toEqual({ name: "milk", times: 2 });
    expect(body.slots).toEqual([{ slot: "breakfast", meals: 0 }, { slot: "lunch", meals: 1 }, { slot: "dinner", meals: 2 }]);
    expect(body.itemSources.find((s) => s.source === "chat")?.items).toBe(1);
    expect(body.tripDays[1]).toBe(1);
    const person = (id: string) => body.people.find((p) => p.userId === id);
    expect(person(robin.id)).toEqual({ userId: robin.id, mealsCooked: 1, itemsAdded: 2, itemsTicked: 0, trips: 0, choresDone: 2 });
    expect(person(sam.id)).toMatchObject({ mealsCooked: 2, itemsAdded: 1, itemsTicked: 1, trips: 1 });
  });

  it("counts someone's private things only for them", async () => {
    const { body } = await get(sam);
    expect(body.totals.mealsPlanned).toBe(4);
    expect(body.totals.itemsAdded).toBe(4);
    expect(body.totals.recipesAdded).toBe(2);
    expect(body.topRecipes.map((r) => r.title)).toContain("Secret cake");
    const robins = await get(robin);
    expect(robins.body.topRecipes.map((r) => r.title)).not.toContain("Secret cake");
    expect(robins.body.topItems.map((i) => i.name)).not.toContain("necklace");
  });

  it("shows nothing of a household to someone outside it", async () => {
    const outsider = await get(eve, `household=${home}&to=${TO}&weeks=2`);
    expect(outsider.status).toBe(404);
    const own = await get(eve);
    expect(own.body.totals.mealsPlanned).toBe(0);
    expect(own.body.people.map((p) => p.userId)).toEqual([eve.id]);
  });

  it("refuses a period it can't show", async () => {
    expect((await get(robin, "weeks=100")).status).toBe(400);
    expect((await get(robin, "to=yesterday")).status).toBe(400);
  });
});
