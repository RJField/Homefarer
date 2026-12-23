import type { Meal, MealSwaps, ShoppedFor, ShoppingList } from "@homefarer/shared";
import { beforeEach, describe, expect, it } from "vitest";

import { household, signUp, type TestUser } from "./helpers";

let alice: TestUser, bob: TestUser, outsider: TestUser, home: string;

async function json<T>(res: Promise<Response>): Promise<T> {
  return (await (await res).json()) as T;
}

beforeEach(async () => {
  [alice, bob, outsider] = await Promise.all([signUp("alice"), signUp("bob"), signUp("eve")]);
  home = await household([[alice, "owner"], [bob, "adult"]]);
});

async function recipe(title: string, ingredients: object[], extra: object = {}) {
  return json<{ id: string }>(
    alice.request("/api/recipes", {
      method: "POST",
      body: { title, servings: 2, ingredients, steps: ["Cook."], householdId: home, visibility: "household", ...extra },
    }),
  );
}
const plan = (day: string, recipeId: string, servings = 2) =>
  json<Meal>(alice.request("/api/meal-plan", { method: "POST", body: { day, recipeId, servings } }));
const swaps = (id: string, user = alice) => json<MealSwaps>(user.request(`/api/meal-plan/${id}/swaps`));
const patch = (id: string, body: object, user = alice) => user.request(`/api/meal-plan/${id}`, { method: "PATCH", body });
const list = (id: string) => json<ShoppingList>(alice.request(`/api/lists/${id}`));

async function open(listId: string) {
  return Object.fromEntries((await list(listId)).items.filter((i) => !i.checked).map((i) => [i.text, `${i.quantity} ${i.unit}`]));
}
async function buy(listId: string, ...names: string[]) {
  for (const i of (await list(listId)).items) {
    if (names.includes(i.text)) await alice.request(`/api/lists/${listId}/items/${i.id}`, { method: "PATCH", body: { checked: true } });
  }
}

const SOUP = [
  { quantity: 2, unit: "piece", name: "onion" },
  { quantity: 400, unit: "g", name: "tinned tomatoes" },
  { quantity: 1, unit: "piece", name: "bread" },
];

describe("swapping a planned meal", () => {
  it("says what each option does to the shop, and the swap does exactly that", async () => {
    const soup = await recipe("Soup", SOUP, { cookMinutes: 25 });
    const curry = await recipe("Curry", [
      { quantity: 1, unit: "piece", name: "onions" },
      { quantity: 200, unit: "g", name: "spinach" },
    ]);
    const twin = await recipe("Same again", SOUP);
    const stew = await recipe("Stew", [{ quantity: 1, unit: "piece", name: "onion" }]);
    const meal = await plan("2027-01-14", soup.id);
    await plan("2027-01-12", stew.id);

    const s = await swaps(meal.id, bob);
    expect(s.current).toEqual({ minutes: 25, lastDay: null, nextDay: null });
    expect(s.bought).toEqual([]);
    const of = (id: string) => s.options.find((o) => o.recipeId === id)!;
    expect(s.options.map((o) => o.recipeId)).not.toContain(soup.id);
    expect(of(twin.id).effect).toEqual({ adds: [], drops: [], changes: [], usesBought: [] });
    expect(of(curry.id).effect).toEqual({
      adds: [{ text: "spinach", quantity: 200, unit: "g" }],
      drops: [{ text: "bread", quantity: 1, unit: "piece" }, { text: "tinned tomatoes", quantity: 400, unit: "g" }],
      changes: ["onions"],
      usesBought: [],
    });
    // The onion line is also for the stew, so ordering in only lowers it.
    expect(s.withoutRecipe).toMatchObject({ adds: [], changes: ["onion"] });
    expect(s.withoutRecipe.drops).toHaveLength(2);
    // Planned two days earlier: still there, further down.
    expect(of(stew.id).lastDay).toBe("2027-01-12");
    expect(s.options.at(-1)!.recipeId).toBe(stew.id);

    expect(await open(meal.listId!)).toEqual({ onion: "3 piece", "tinned tomatoes": "400 g", bread: "1 piece" });
    const swapped = await json<Meal>(patch(meal.id, { recipeId: curry.id }, bob));
    expect(swapped).toMatchObject({ id: meal.id, title: "Curry", recipeId: curry.id, servings: 2, listId: meal.listId });
    expect(await open(meal.listId!)).toEqual({ onion: "2 piece", spinach: "200 g" });

    const out = await json<Meal>(patch(meal.id, { recipeId: null, title: "Order in" }));
    expect(out).toMatchObject({ title: "Order in", recipeId: null, listedAt: null });
    expect(await open(meal.listId!)).toEqual({ onion: "1 piece" });
    // And back to a recipe from a meal without one.
    await patch(meal.id, { recipeId: soup.id });
    expect(await open(meal.listId!)).toEqual({ onion: "3 piece", "tinned tomatoes": "400 g", bread: "1 piece" });
  });

  it("keeps staples off the list, before and after", async () => {
    await alice.request("/api/ingredients", { method: "POST", body: { names: ["Rice"] } });
    const soup = await recipe("Soup", SOUP);
    const bowl = await recipe("Rice bowl", [{ quantity: 200, unit: "g", name: "rice" }, { quantity: 1, unit: "piece", name: "avocado" }]);
    const meal = await plan("2099-01-14", soup.id);
    expect((await swaps(meal.id)).options[0]!.effect.adds.map((a) => a.text)).toEqual(["avocado"]);
    await patch(meal.id, { recipeId: bowl.id });
    expect(await open(meal.listId!)).toEqual({ avocado: "1 piece" });
    expect((await list(meal.listId!)).atHome).toEqual(["rice"]);
  });

  it("doesn't suggest what clashes with someone's diet, another meal's recipes or private ones, but still offers them", async () => {
    await bob.request("/api/me/dietary", { method: "PUT", body: { groups: [], ingredients: [{ name: "peanuts", strict: true }] } });
    const soup = await recipe("Soup", SOUP);
    await recipe("Satay", [{ quantity: 100, unit: "g", name: "peanuts" }]);
    await recipe("Pancakes", [{ quantity: 2, unit: "piece", name: "eggs" }], { tags: ["Breakfast"] });
    await recipe("Secret", [{ quantity: 1, unit: "piece", name: "leek" }], { householdId: null, visibility: "private" });
    await recipe("Stew", [{ quantity: 1, unit: "piece", name: "leek" }]);
    const meal = await plan("2027-01-14", soup.id);
    const { options } = await swaps(meal.id);
    expect(options.filter((o) => o.suggested).map((o) => o.title)).toEqual(["Stew"]);
    expect(options.map((o) => o.title).sort()).toEqual(["Pancakes", "Satay", "Secret", "Stew"]);
    expect(options.find((o) => o.title === "Satay")!.conflicts[0]).toMatchObject({ userId: bob.id });
    // Bob isn't told about Alice's private recipe, and can't swap to it.
    expect((await swaps(meal.id, bob)).options.map((o) => o.title)).not.toContain("Secret");
    expect((await patch(meal.id, { recipeId: options.find((o) => o.title === "Secret")!.recipeId }, bob)).status).toBe(404);
  });

  it("is only for people who can change the meal, and needs a title without a recipe", async () => {
    const meal = await plan("2027-01-14", (await recipe("Soup", SOUP)).id);
    expect((await outsider.request(`/api/meal-plan/${meal.id}/swaps`)).status).toBe(404);
    expect((await patch(meal.id, { recipeId: null })).status).toBe(400);
    expect((await patch(meal.id, { title: "Stew" })).status).toBe(400);
  });
});

describe("a meal that has been shopped for", () => {
  const remove = (id: string, query = "") => alice.request(`/api/meal-plan/${id}${query}`, { method: "DELETE" });

  it("isn't removed until the person says so", async () => {
    const meal = await plan("2027-01-14", (await recipe("Soup", SOUP)).id);
    await buy(meal.listId!, "onion", "bread");
    const res = await remove(meal.id, "?unlessShopped=1");
    expect(res.status).toBe(409);
    expect((await res.json()) as ShoppedFor).toEqual({
      error: "This has been shopped for",
      shoppedFor: [{ text: "bread", quantity: 1, unit: "piece" }, { text: "onion", quantity: 2, unit: "piece" }],
    });
    // Nothing changed.
    expect(await open(meal.listId!)).toEqual({ "tinned tomatoes": "400 g" });

    expect((await remove(meal.id)).status).toBe(204);
    // What's bought stays in the basket; the rest comes off.
    expect((await list(meal.listId!)).items.map((i) => `${i.text} ${i.checked}`).sort()).toEqual(["bread true", "onion true"]);
  });

  it("goes straight away when nothing was bought for it, even if something else was", async () => {
    const soup = await plan("2027-01-14", (await recipe("Soup", SOUP)).id);
    const stew = await plan("2027-01-15", (await recipe("Stew", [{ quantity: 1, unit: "piece", name: "leek" }])).id);
    await buy(soup.listId!, "bread");
    expect((await remove(stew.id, "?unlessShopped=1")).status).toBe(204);
  });

  it("counts what's bought towards the swap, and towards more servings", async () => {
    const soup = await recipe("Soup", SOUP);
    const tart = await recipe("Tart", [{ quantity: 3, unit: "piece", name: "onion" }, { quantity: 1, unit: "piece", name: "pastry" }]);
    const meal = await plan("2027-01-14", soup.id);
    await buy(meal.listId!, "onion", "tinned tomatoes");

    const s = await swaps(meal.id);
    expect(s.bought.map((b) => b.text)).toEqual(["onion", "tinned tomatoes"]);
    expect(s.options[0]!.effect).toEqual({
      adds: [{ text: "onion", quantity: 1, unit: "piece" }, { text: "pastry", quantity: 1, unit: "piece" }],
      drops: [{ text: "bread", quantity: 1, unit: "piece" }],
      changes: [],
      usesBought: ["onion"],
    });
    // Twice the soup: only the second half is still to buy.
    await patch(meal.id, { servings: 4 });
    expect(await open(meal.listId!)).toEqual({ onion: "2 piece", "tinned tomatoes": "400 g", bread: "2 piece" });
    await patch(meal.id, { servings: 2 });
    expect(await open(meal.listId!)).toEqual({ bread: "1 piece" });
    await patch(meal.id, { recipeId: tart.id });
    expect(await open(meal.listId!)).toEqual({ onion: "1 piece", pastry: "1 piece" });
  });

  it("is remembered when a new week empties the basket", async () => {
    const checkin = (week: string) => alice.request(`/api/checkins/current?week=${week}&since=${week}T00:00:00Z`);
    await checkin("2028-01-03");
    const soup = await recipe("Soup", SOUP);
    const monday = await plan("2028-01-10", soup.id);
    const past = await plan("2028-01-09", soup.id);
    // Shopping on Sunday for the week from Monday.
    await buy(monday.listId!, "onion");
    await checkin("2028-01-10");
    expect((await list(monday.listId!)).items.some((i) => i.checked)).toBe(false);

    const res = await remove(monday.id, "?unlessShopped=1");
    expect(res.status).toBe(409);
    expect(((await res.json()) as ShoppedFor).shoppedFor).toEqual([{ text: "onion", quantity: 2, unit: "piece" }]);
    expect((await remove(past.id, "?unlessShopped=1")).status).toBe(204);
  });
});
