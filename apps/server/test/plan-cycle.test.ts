import type { ClearedPastMeals, PastMeal } from "@homefarer/shared";
import { beforeAll, describe, expect, it } from "vitest";

import { household, signUp, type TestUser } from "./helpers";

async function json<T>(res: Promise<Response>): Promise<T> {
  return (await (await res).json()) as T;
}

interface Item { id: string; text: string; quantity: number | null; unit: string | null; checked: boolean }
interface ListSummary { id: string; name: string; visibility: string }
interface Meal { id: string; listedAt: string | null }

async function makeRecipe(user: TestUser, householdId: string, title: string, ingredients: object[]) {
  return json<{ id: string }>(
    user.request("/api/recipes", {
      method: "POST",
      body: { title, servings: 2, ingredients, steps: ["Cook."], householdId, visibility: "household" },
    }),
  );
}

const plan = (u: TestUser, day: string, recipeId: string) =>
  json<Meal>(u.request("/api/meal-plan", { method: "POST", body: { day, slot: "dinner", recipeId, servings: 2 } }));

async function lists(u: TestUser) {
  return json<ListSummary[]>(u.request("/api/lists"));
}

async function items(u: TestUser, listId: string) {
  return (await json<{ items: Item[] }>(u.request(`/api/lists/${listId}`))).items;
}

/** Unticked lines as "name": "amount unit". */
async function amounts(u: TestUser, listId: string) {
  return Object.fromEntries((await items(u, listId)).filter((i) => !i.checked).map((i) => [i.text, `${i.quantity} ${i.unit}`]));
}

const tick = (u: TestUser, listId: string, itemId: string) =>
  u.request(`/api/lists/${listId}/items/${itemId}`, { method: "PATCH", body: { checked: true } });

describe("clearing past meals off the list", () => {
  let alice: TestUser, bob: TestUser, outsider: TestUser, home: string;
  beforeAll(async () => {
    [alice, bob, outsider] = await Promise.all([signUp("alice"), signUp("bob"), signUp("eve")]);
    home = await household([[alice, "owner"], [bob, "adult"]]);
  });

  it("shows what past meals put on the list, by meal, then takes only that off", async () => {
    const curry = await makeRecipe(alice, home, "Curry", [
      { quantity: 2, unit: "piece", name: "onion" },
      { quantity: 400, unit: "ml", name: "coconut milk" },
    ]);
    const salad = await makeRecipe(alice, home, "Salad", [
      { quantity: 1, unit: "piece", name: "onion" },
      { quantity: 1, unit: "piece", name: "cucumber" },
    ]);
    await plan(alice, "2026-03-02", curry.id);
    await plan(bob, "2026-03-03", salad.id);
    await plan(alice, "2026-03-06", salad.id);
    const [list] = await lists(alice);
    // Typed in by hand: stays whatever happens.
    await alice.request(`/api/lists/${list!.id}/items`, { method: "POST", body: { text: "bread" } });
    expect(await amounts(alice, list!.id)).toMatchObject({ onion: "4 piece", "coconut milk": "400 ml", cucumber: "2 piece" });

    // Today is the 5th: the 2nd and 3rd are past, the 6th isn't.
    const preview = await json<PastMeal[]>(alice.request(`/api/lists/past-meals?today=2026-03-05&list=${list!.id}`));
    expect(preview.map((m) => `${m.day} ${m.title}`)).toEqual(["2026-03-02 Curry", "2026-03-03 Salad"]);
    expect(preview[0]!.listName).toBe(list!.name);
    const curryLines = Object.fromEntries(preview[0]!.items.map((i) => [i.text, `${i.quantity} ${i.unit} ${i.goes ? "goes" : "stays"}`]));
    // Onions are also for Friday's salad, so that line only goes down.
    expect(curryLines).toEqual({ onion: "2 piece stays", "coconut milk": "400 ml goes" });
    // The same answer without naming a list, for the plan screen.
    expect(await json<PastMeal[]>(bob.request("/api/lists/past-meals?today=2026-03-05"))).toHaveLength(2);
    // Nothing for someone outside the household.
    expect(await json<PastMeal[]>(outsider.request("/api/lists/past-meals?today=2026-03-05"))).toEqual([]);
    expect((await alice.request("/api/lists/past-meals?today=soon")).status).toBe(400);

    const cleared = await json<ClearedPastMeals>(
      alice.request("/api/lists/past-meals/clear", { method: "POST", body: { today: "2026-03-05", listId: list!.id } }),
    );
    expect(cleared).toEqual({ meals: 2, removed: 1, reduced: 2 });
    expect(await amounts(alice, list!.id)).toEqual({ onion: "1 piece", cucumber: "1 piece", bread: "null null" });
    expect(await json<PastMeal[]>(alice.request(`/api/lists/past-meals?today=2026-03-05&list=${list!.id}`))).toEqual([]);
  });

  it("leaves what's already ticked off", async () => {
    const soup = await makeRecipe(alice, home, "Soup", [{ quantity: 1, unit: "l", name: "stock" }]);
    await plan(alice, "2026-04-01", soup.id);
    const [list] = await lists(alice);
    const stock = (await items(alice, list!.id)).find((i) => i.text === "stock")!;
    await tick(alice, list!.id, stock.id);
    const past = await json<PastMeal[]>(alice.request(`/api/lists/past-meals?today=2026-04-05`));
    expect(past.map((m) => m.title)).not.toContain("Soup");
    await alice.request("/api/lists/past-meals/clear", { method: "POST", body: { today: "2026-04-05" } });
    expect((await items(alice, list!.id)).find((i) => i.id === stock.id)?.checked).toBe(true);
  });
});

describe("the planning cycle", () => {
  let alice: TestUser, bob: TestUser, home: string;
  beforeAll(async () => {
    [alice, bob] = await Promise.all([signUp("alice"), signUp("bob")]);
    home = await household([[alice, "owner"], [bob, "adult"]]);
  });

  const checkin = (u: TestUser, week: string, peek = false) =>
    json<{ id: string; weekStart: string; list: { id: string; name: string } | null } | null>(
      u.request(`/api/checkins/current?week=${week}&since=${week}T00:00:00Z${peek ? "&create=0" : ""}`),
    );

  it("clears what was ticked off when a new cycle starts, once, and keeps the rest", async () => {
    const first = (await checkin(alice, "2028-01-03"))!;
    const listId = first.list!.id;
    // A new weekly list is named for the days it's for.
    expect(first.list!.name).toBe("Weekly groceries · 3–9 Jan");
    for (const text of ["milk", "eggs", "flour"]) {
      await alice.request(`/api/lists/${listId}/items`, { method: "POST", body: { text } });
    }
    const [milk, eggs] = await items(alice, listId);
    await tick(alice, listId, milk!.id);
    await tick(bob, listId, eggs!.id);

    // Just peeking from Home in the new week is enough.
    expect(await checkin(bob, "2028-01-10", true)).toBeNull();
    expect((await items(alice, listId)).map((i) => `${i.text}${i.checked ? " ✓" : ""}`)).toEqual(["flour"]);

    // Ticked in the new cycle: stays when someone else opens it.
    const [flour] = await items(alice, listId);
    await tick(alice, listId, flour!.id);
    const second = (await checkin(alice, "2028-01-10"))!;
    expect(second.list!.id).toBe(listId);
    // The same list carries on under the new cycle's days.
    expect(second.list!.name).toBe("Weekly groceries · 10–16 Jan");
    expect((await items(alice, listId)).map((i) => `${i.text}${i.checked ? " ✓" : ""}`)).toEqual(["flour ✓"]);
    // An app still on an older week resets nothing.
    await checkin(bob, "2028-01-03");
    expect(await items(alice, listId)).toHaveLength(1);
  });

  it("is set by the owner: start day, every other week, and a new list each time", async () => {
    const put = (u: TestUser, planCycle: object) => u.request(`/api/household/${home}/settings`, { method: "PUT", body: { planCycle } });
    expect((await put(bob, { startDay: 6, weeks: 1, anchor: "2028-01-15", list: "same" })).status).toBe(403);
    expect((await put(alice, { startDay: 9, weeks: 1, anchor: "2028-01-15", list: "same" })).status).toBe(400);
    // Saturdays, every other week, from the 15th; the anchor lands on its Saturday.
    const res = await put(alice, { startDay: 6, weeks: 2, anchor: "2028-01-17", list: "fresh" });
    expect(res.status).toBe(200);
    const cycle = { startDay: 6, weeks: 2, anchor: "2028-01-15", list: "fresh" };
    expect((await res.json()).planCycle).toEqual(cycle);
    const me = await json<{ households: { planCycle: object }[] }>(bob.request("/api/me"));
    expect(me.households[0]!.planCycle).toEqual(cycle);

    // Last cycle's list has something bought and something still to get.
    const [list] = (await lists(alice)).filter((l) => l.visibility === "household");
    await alice.request(`/api/lists/${list!.id}/items`, { method: "POST", body: { text: "rice" } });
    await alice.request(`/api/lists/${list!.id}/items`, { method: "POST", body: { text: "beans" } });
    const rice = (await items(alice, list!.id)).find((i) => i.text === "rice")!;
    await tick(alice, list!.id, rice.id);
    const pasta = await makeRecipe(alice, home, "Pasta", [{ quantity: 500, unit: "g", name: "pasta" }]);
    const meal = await plan(alice, "2028-01-20", pasta.id);
    expect(meal.listedAt).not.toBeNull();

    // A day in the middle of the cycle reads as the cycle's first day.
    const now = (await checkin(bob, "2028-01-17"))!;
    expect(now.weekStart).toBe("2028-01-15");
    expect(now.list!.id).not.toBe(list!.id);
    expect(now.list!.name).toBe("Weekly groceries · 15–28 Jan");
    // Still to buy, and the upcoming meal's groceries, moved over.
    expect((await items(alice, now.list!.id)).map((i) => i.text).sort()).toEqual(["beans", "pasta"]);
    // What was bought stays on the old list, named for its cycle.
    const old = (await lists(alice)).find((l) => l.id === list!.id)!;
    expect(old.name).toBe("Weekly groceries · 10–23 Jan");
    expect((await items(alice, old.id)).map((i) => `${i.text}${i.checked ? " ✓" : ""}`)).toEqual(["flour ✓", "rice ✓"]);
    // New meals go on this cycle's list.
    await plan(bob, "2028-01-21", pasta.id);
    expect(await amounts(alice, now.list!.id)).toMatchObject({ pasta: "1000 g" });
    // Two weeks on, the next cycle; the week between isn't one.
    expect((await checkin(alice, "2028-01-24"))!.weekStart).toBe("2028-01-15");
    expect((await checkin(alice, "2028-01-29"))!.weekStart).toBe("2028-01-29");
  });
});
