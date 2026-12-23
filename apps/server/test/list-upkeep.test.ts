import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { db } from "../src/db";
import { asUser } from "../src/db/request";
import { purchase } from "../src/db/schema";
import { household, signUp, type TestUser } from "./helpers";

/**
 * The grocery list keeps up with what people do elsewhere: taking a line off
 * sticks, correcting a recipe reaches the meals that use it, and what's
 * ticked off is remembered.
 */
let alice: TestUser, bob: TestUser, stranger: TestUser;
let home: string;

beforeAll(async () => {
  [alice, bob, stranger] = await Promise.all([signUp("alice"), signUp("bob"), signUp("eve")]);
  home = await household([[alice, "owner"], [bob, "adult"]]);
  await household([[stranger, "owner"]]);
});

interface Ing { quantity: number | null; unit: string | null; name: string }
interface Item { id: string; text: string; quantity: number | null; unit: string | null; checked: boolean }
interface List { id: string; atHome: string[]; items: Item[] }
interface Meal { id: string; listId: string | null }

const json = async <T>(res: Promise<Response>) => (await (await res).json()) as T;
const g = (quantity: number, name: string): Ing => ({ quantity, unit: "g", name });
const pc = (quantity: number, name: string): Ing => ({ quantity, unit: "piece", name });

const recipe = (title: string, ingredients: Ing[]) =>
  json<{ id: string }>(alice.request("/api/recipes", {
    method: "POST", body: { title, servings: 2, ingredients, steps: ["Cook."], householdId: home, visibility: "household" },
  }));
const correct = async (id: string, ingredients: Ing[], servings = 2) =>
  expect((await alice.request(`/api/recipes/${id}`, { method: "PUT", body: { title: "Corrected", servings, ingredients, steps: ["Cook."] } })).status).toBe(200);
const plan = (recipeId: string, day: string) =>
  json<Meal>(alice.request("/api/meal-plan", { method: "POST", body: { day, recipeId, servings: 2 } }));
const serve = (id: string, servings: number) => alice.request(`/api/meal-plan/${id}`, { method: "PATCH", body: { servings } });

/** A new, empty household list, so planned meals go on it. */
async function freshList(): Promise<string> {
  for (const l of await json<List[]>(alice.request("/api/lists"))) await alice.request(`/api/lists/${l.id}`, { method: "DELETE" });
  const body = { name: "Groceries", kind: "household", householdId: home, visibility: "household" };
  return (await json<List>(alice.request("/api/lists", { method: "POST", body }))).id;
}
const list = (id: string) => json<List>(alice.request(`/api/lists/${id}`));
async function open(id: string) {
  return Object.fromEntries((await list(id)).items.filter((i) => !i.checked).map((i) => [i.text, `${i.quantity} ${i.unit}`]));
}
const find = async (id: string, text: string) => (await list(id)).items.find((i) => i.text === text)!;
const tick = async (id: string, text: string, checked = true, who = alice) =>
  who.request(`/api/lists/${id}/items/${(await find(id, text)).id}`, { method: "PATCH", body: { checked } });
const takeOff = async (id: string, text: string) =>
  alice.request(`/api/lists/${id}/items/${(await find(id, text)).id}`, { method: "DELETE" });

describe("taking a line off the list", () => {
  it("sticks when the meal changes, for every meal that needed it", async () => {
    const l = await freshList();
    const salad = await recipe("Salad", [pc(1, "lemon"), g(200, "feta")]);
    const a = await plan(salad.id, "2099-01-05");
    const b = await plan(salad.id, "2099-01-06");
    expect((await takeOff(l, "lemon")).status).toBe(204);
    await serve(a.id, 4);
    await serve(b.id, 4);
    expect(await open(l)).toEqual({ feta: "800 g" });
    expect((await list(l)).atHome).toEqual(["lemon"]);
    // Only those meals: planned again, it's needed again.
    await plan(salad.id, "2099-01-07");
    expect(await open(l)).toEqual({ feta: "1000 g", lemon: "1 piece" });
  });

  it("still counts a ticked line as bought", async () => {
    const l = await freshList();
    const meal = await plan((await recipe("Salad", [pc(1, "lemon"), g(200, "feta")])).id, "2099-01-05");
    await tick(l, "feta");
    await takeOff(l, "feta");
    await serve(meal.id, 4);
    expect(await open(l)).toEqual({ lemon: "2 piece", feta: "200 g" });
  });
});

describe("correcting a recipe", () => {
  it("changes the list for meals to come, in place", async () => {
    const l = await freshList();
    const stew = await recipe("Stew", [g(400, "beef"), pc(1, "leek")]);
    await plan(stew.id, "2099-01-05");
    await plan((await recipe("Burgers", [g(300, "beef")])).id, "2099-01-06");
    const before = await find(l, "beef");
    await correct(stew.id, [g(800, "beef"), pc(3, "carrots")]);
    expect(await open(l)).toEqual({ beef: "1100 g", carrots: "3 piece" });
    expect((await find(l, "beef")).id).toBe(before.id);
    // Serving four instead of two halves what a meal for two needs.
    await correct(stew.id, [g(800, "beef"), pc(3, "carrots")], 4);
    expect(await open(l)).toEqual({ beef: "700 g", carrots: "2 piece" });
  });

  it("leaves past meals and bought things alone, and adds only what's missing", async () => {
    const l = await freshList();
    const stew = await recipe("Stew", [g(400, "beef"), pc(1, "leek")]);
    await plan(stew.id, "2020-01-05");
    await correct(stew.id, [g(500, "beef"), pc(1, "leek")]);
    expect(await open(l)).toEqual({ beef: "400 g", leek: "1 piece" });

    const l2 = await freshList();
    await plan(stew.id, "2099-01-05");
    await tick(l2, "beef");
    await correct(stew.id, [g(800, "beef"), pc(1, "leek")]);
    expect(await open(l2)).toEqual({ beef: "300 g", leek: "1 piece" });
  });

  it("keeps off what was taken off, and new ingredients that are staples", async () => {
    const l = await freshList();
    await alice.request("/api/ingredients", { method: "POST", body: { names: ["Cumin"] } });
    const stew = await recipe("Stew", [g(400, "beef"), pc(1, "leek")]);
    await plan(stew.id, "2099-01-05");
    await takeOff(l, "leek");
    await correct(stew.id, [g(500, "beef"), pc(2, "leek"), g(5, "cumin")]);
    expect(await open(l)).toEqual({ beef: "500 g" });
  });

  it("doesn't bring back a list someone deleted", async () => {
    const l = await freshList();
    const stew = await recipe("Stew", [g(400, "beef")]);
    await plan(stew.id, "2099-01-05");
    await alice.request(`/api/lists/${l}`, { method: "DELETE" });
    await correct(stew.id, [g(500, "beef")]);
    expect(await json<List[]>(alice.request("/api/lists"))).toEqual([]);
  });
});

describe("purchase history", () => {
  const history = () => db.select().from(purchase).where(eq(purchase.householdId, home)).orderBy(purchase.boughtAt);
  async function typed(id: string, text: string) {
    await alice.request(`/api/lists/${id}/items`, { method: "POST", body: { text, quantity: 1, unit: "l" } });
  }

  it("notes what's ticked off a shared list, and outlives the line", async () => {
    await db.delete(purchase);
    const l = await freshList();
    await typed(l, "Olive oil");
    await tick(l, "Olive oil", true, bob);
    await takeOff(l, "Olive oil");
    expect(await history()).toMatchObject([{ key: "olive oil", name: "Olive oil", quantity: 1, unit: "l", boughtBy: bob.id }]);
    const mine = await json<{ purchases: { name: string }[] }>(bob.request("/api/me/export"));
    expect(mine.purchases.map((p) => p.name)).toEqual(["Olive oil"]);
  });

  it("takes a slip back, but not something wanted again days later", async () => {
    await db.delete(purchase);
    const l = await freshList();
    await typed(l, "Milk");
    await tick(l, "Milk");
    await tick(l, "Milk", false);
    expect(await history()).toEqual([]);
    await tick(l, "Milk");
    await db.update(purchase).set({ boughtAt: new Date(Date.now() - 3 * 86_400_000) });
    await tick(l, "Milk", false);
    await tick(l, "Milk");
    expect(await history()).toHaveLength(2);
  });

  it("never notes private lists, and stays inside the household", async () => {
    await db.delete(purchase);
    const own = await json<List>(alice.request("/api/lists", { method: "POST", body: { name: "Gifts", kind: "personal", householdId: null, visibility: "private" } }));
    await typed(own.id, "Surprise watch");
    await tick(own.id, "Surprise watch");
    expect(await history()).toEqual([]);

    await db.insert(purchase).values({ householdId: home, listItemId: own.id, key: "tea", name: "Tea", boughtBy: alice.id });
    expect(await asUser(bob.id, (tx) => tx.select().from(purchase))).toHaveLength(1);
    expect(await asUser(stranger.id, (tx) => tx.select().from(purchase))).toEqual([]);
    await expect(
      asUser(stranger.id, (tx) => tx.insert(purchase).values({ householdId: home, listItemId: own.id, key: "x", name: "X", boughtBy: stranger.id })),
    ).rejects.toThrow();
  });
});
