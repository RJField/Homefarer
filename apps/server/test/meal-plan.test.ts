import { beforeAll, describe, expect, it } from "vitest";
import { household, signUp, type TestUser } from "./helpers";

let alice: TestUser, bob: TestUser, outsider: TestUser;

beforeAll(async () => {
  [alice, bob, outsider] = await Promise.all([signUp("alice"), signUp("bob"), signUp("eve")]);
  await household([[alice, "owner"], [bob, "adult"]]);
});

async function json<T>(res: Promise<Response>): Promise<T> {
  return (await (await res).json()) as T;
}

interface Meal { id: string; day: string; slot: string; title: string; servings: number; recipeId: string | null; listedAt: string | null }
interface Source { source: string; label: string | null; quantity: number | null; unit: string | null; addedByName: string | null; day: string | null }
interface Item { id: string; text: string; quantity: number | null; unit: string | null; checked: boolean; source: string; sources: Source[] }

async function makeRecipe(user: TestUser, title: string, visibility: "private" | "household", ingredients: object[]) {
  const me = await json<{ households: { id: string }[] }>(user.request("/api/me"));
  return json<{ id: string }>(
    user.request("/api/recipes", {
      method: "POST",
      body: { title, servings: 2, ingredients, steps: ["Cook."], householdId: me.households[0]?.id ?? null, visibility },
    }),
  );
}

async function makeList(user: TestUser) {
  const me = await json<{ households: { id: string }[] }>(user.request("/api/me"));
  const body = { name: "Weekly groceries", kind: "household", householdId: me.households[0]!.id, visibility: "household" };
  return json<{ id: string }>(user.request("/api/lists", { method: "POST", body }));
}

const week = "from=2027-01-04&to=2027-01-10";

/** Removes every grocery list Alice and Bob can see, so the next meal starts from nothing. */
async function clearLists() {
  for (const user of [alice, bob]) {
    const lists = await json<{ id: string; ownerId: string }[]>(user.request("/api/lists"));
    for (const l of lists) await user.request(`/api/lists/${l.id}`, { method: "DELETE" });
  }
}

/** A new, empty household grocery list: the one planned meals now go on. */
async function freshList() {
  await clearLists();
  return makeList(alice);
}

async function listItems(listId: string, user: TestUser = alice) {
  return (await json<{ items: Item[] }>(user.request(`/api/lists/${listId}`))).items;
}

/** Unticked lines as "name": "amount unit". */
async function amounts(listId: string, user: TestUser = alice) {
  const items = (await listItems(listId, user)).filter((i) => !i.checked);
  return Object.fromEntries(items.map((i) => [i.text, `${i.quantity} ${i.unit}`]));
}

describe("meal plan", () => {
  it("puts meals on the household's shared week, in day and slot order", async () => {
    const soup = await makeRecipe(alice, "Soup", "household", [{ quantity: 1, unit: "l", name: "stock" }]);
    await alice.request("/api/meal-plan", { method: "POST", body: { day: "2027-01-05", slot: "dinner", recipeId: soup.id } });
    await alice.request("/api/meal-plan", { method: "POST", body: { day: "2027-01-05", slot: "lunch", title: "Leftovers" } });
    await bob.request("/api/meal-plan", { method: "POST", body: { day: "2027-01-04", title: "Pizza night" } });
    const mine = await bob.request("/api/meal-plan", { method: "POST", body: { day: "2027-01-06", title: "Bob's secret snack", slot: "lunch", shared: false } });
    expect(mine.status).toBe(201);

    const forAlice = await json<Meal[]>(alice.request(`/api/meal-plan?${week}`));
    expect(forAlice.map((m) => `${m.day} ${m.slot} ${m.title}`)).toEqual([
      "2027-01-04 dinner Pizza night",
      "2027-01-05 lunch Leftovers",
      "2027-01-05 dinner Soup",
    ]);
    expect((await json<Meal[]>(bob.request(`/api/meal-plan?${week}`))).map((m) => m.title)).toContain("Bob's secret snack");
    expect(await json<Meal[]>(outsider.request(`/api/meal-plan?${week}`))).toEqual([]);
  });

  it("moves and removes meals, for household members only", async () => {
    const m = await json<Meal>(alice.request("/api/meal-plan", { method: "POST", body: { day: "2027-01-07", title: "Tacos" } }));
    expect((await outsider.request(`/api/meal-plan/${m.id}`, { method: "PATCH", body: { day: "2027-01-08" } })).status).toBe(404);
    const moved = await json<Meal>(bob.request(`/api/meal-plan/${m.id}`, { method: "PATCH", body: { day: "2027-01-08", slot: "lunch" } }));
    expect([moved.day, moved.slot]).toEqual(["2027-01-08", "lunch"]);
    expect((await bob.request(`/api/meal-plan/${m.id}`, { method: "DELETE" })).status).toBe(204);
  });

  it("won't plan a recipe the person can't see", async () => {
    const secret = await makeRecipe(outsider, "Secret", "private", []);
    const res = await alice.request("/api/meal-plan", { method: "POST", body: { day: "2027-01-05", recipeId: secret.id } });
    expect(res.status).toBe(404);
  });

  it("puts a planned meal's ingredients on the household's grocery list right away, scaled, merged and minus what's at home", async () => {
    const list = await freshList();
    const pasta = await makeRecipe(alice, "Pasta", "household", [
      { quantity: 200, unit: "g", name: "spaghetti" },
      { quantity: 1, unit: null, name: "onion" },
      { name: "salt" },
    ]);
    const bake = await makeRecipe(alice, "Pasta bake", "household", [
      { quantity: 300, unit: "g", name: "spaghetti" },
      { quantity: 100, unit: "g", name: "cheese" },
    ]);
    // Pasta for 4 (twice the recipe), with the salt already at home.
    const first = await json<Meal>(alice.request("/api/meal-plan", { method: "POST", body: { day: "2027-02-01", recipeId: pasta.id, servings: 4, skip: [2] } }));
    expect(first).toMatchObject({ listId: list.id });
    expect(first.listedAt).not.toBeNull();
    await bob.request("/api/meal-plan", { method: "POST", body: { day: "2027-02-03", recipeId: bake.id, servings: 2 } });
    await bob.request("/api/meal-plan", { method: "POST", body: { day: "2027-02-04", title: "Eat out" } });

    expect(await amounts(list.id)).toEqual({ spaghetti: "700 g", onion: "2 piece", cheese: "100 g" });
    const items = await listItems(list.id);
    expect(items.every((i) => i.source === "meal_plan")).toBe(true);

    // The old "add the week" button has nothing left to add.
    const again = await json<Record<string, number>>(
      bob.request("/api/meal-plan/to-list", { method: "POST", body: { from: "2027-02-01", to: "2027-02-07", listId: list.id } }),
    );
    expect(again.meals).toBe(0);
  });

  it("adds up the same ingredient across the week's meals the way a person would", async () => {
    const list = await freshList();
    // Each recipe serves 2.
    const curry = await makeRecipe(alice, "Curry", "household", [
      { quantity: 1, unit: null, name: "large onion" },
      { quantity: 2, unit: null, name: "cloves garlic" },
      { quantity: 2, unit: "tbsp", name: "olive oil" },
      { quantity: 1, unit: "cup", name: "rice" },
      { name: "salt" },
    ]);
    const salad = await makeRecipe(alice, "Salad", "household", [
      { quantity: 0.5, unit: null, name: "red onion" },
      { quantity: 1, unit: null, name: "clove garlic" },
      { quantity: 1, unit: "tbsp", name: "olive oil" },
      { quantity: 1, unit: "tsp", name: "salt" },
    ]);
    const soup = await makeRecipe(alice, "Soup", "household", [
      { quantity: 1, unit: null, name: "onions" },
      { quantity: 0.5, unit: null, name: "red onion" },
      { quantity: 1, unit: "cup", name: "rice" },
    ]);
    await alice.request("/api/meal-plan", { method: "POST", body: { day: "2027-04-05", recipeId: curry.id, servings: 2 } });
    await alice.request("/api/meal-plan", { method: "POST", body: { day: "2027-04-06", recipeId: salad.id, servings: 2 } });
    await alice.request("/api/meal-plan", { method: "POST", body: { day: "2027-04-07", recipeId: soup.id, servings: 2 } });

    expect(await amounts(list.id)).toEqual({
      "large onion": "2 piece", // 1 large onion + 1 onion
      "cloves garlic": "3 piece", // 2 cloves + 1 clove
      "olive oil": "3 tbsp", // not 44.36 ml
      rice: "2 cup", // not 473.18 ml
      salt: "1 tsp", // the curry's "salt" has no amount; the salad says how much
      "red onion": "1 piece", // half in the salad, half in the soup: one onion, not two
    });
  });

  it("shows which meals put each line on the list, how much each, and who planned it", async () => {
    const list = await freshList();
    await bob.request(`/api/lists/${list.id}/items`, { method: "POST", body: { text: "olive oil", quantity: 1, unit: "tbsp" } });
    const curry = await makeRecipe(alice, "Curry", "household", [{ quantity: 2, unit: "tbsp", name: "olive oil" }]);
    const salad = await makeRecipe(bob, "Salad", "household", [{ quantity: 1, unit: "tbsp", name: "olive oil" }]);
    await alice.request("/api/meal-plan", { method: "POST", body: { day: "2027-05-03", recipeId: curry.id, servings: 4 } });
    await bob.request("/api/meal-plan", { method: "POST", body: { day: "2027-05-04", slot: "lunch", recipeId: salad.id, servings: 2 } });

    const [oil] = await listItems(list.id, bob);
    expect(`${oil!.quantity} ${oil!.unit}`).toBe("6 tbsp");
    expect(oil!.sources.map((s) => [s.source, s.label, `${s.quantity} ${s.unit}`, s.addedByName, s.day])).toEqual([
      ["manual", null, "1 tbsp", "bob", null],
      ["meal_plan", "Curry", "4 tbsp", "alice", "2027-05-03"],
      ["meal_plan", "Salad", "1 tbsp", "bob", "2027-05-04"],
    ]);
  });

  it("takes a removed meal's amounts back off, and drops lines only it needed, but not what's in the basket", async () => {
    const list = await freshList();
    const curry = await makeRecipe(alice, "Curry", "household", [
      { quantity: 0.5, unit: null, name: "onion" },
      { quantity: 2, unit: "tbsp", name: "olive oil" },
      { quantity: 400, unit: "ml", name: "coconut milk" },
      { quantity: 1, unit: null, name: "lime" },
    ]);
    const salad = await makeRecipe(alice, "Salad", "household", [
      { quantity: 0.5, unit: null, name: "onion" },
      { quantity: 1, unit: "tbsp", name: "olive oil" },
    ]);
    const meal = await json<Meal>(alice.request("/api/meal-plan", { method: "POST", body: { day: "2027-06-01", recipeId: curry.id, servings: 2 } }));
    await bob.request("/api/meal-plan", { method: "POST", body: { day: "2027-06-02", recipeId: salad.id, servings: 2 } });
    expect(await amounts(list.id)).toEqual({ onion: "1 piece", "olive oil": "3 tbsp", "coconut milk": "400 ml", lime: "1 piece" });

    // The lime is already in the basket.
    const lime = (await listItems(list.id)).find((i) => i.text === "lime")!;
    await alice.request(`/api/lists/${list.id}/items/${lime.id}`, { method: "PATCH", body: { checked: true } });

    expect((await bob.request(`/api/meal-plan/${meal.id}`, { method: "DELETE" })).status).toBe(204);
    expect(await amounts(list.id)).toEqual({ onion: "1 piece", "olive oil": "1 tbsp" });
    expect((await listItems(list.id)).find((i) => i.text === "lime")).toMatchObject({ checked: true, quantity: 1 });
    const oil = (await listItems(list.id)).find((i) => i.text === "olive oil")!;
    expect(oil.sources.map((s) => s.label)).toEqual(["Salad"]);
  });

  it("changes the amounts on the list when a meal's servings change", async () => {
    const list = await freshList();
    const soup = await makeRecipe(alice, "Soup", "household", [{ quantity: 1, unit: "l", name: "stock" }]);
    const meal = await json<Meal>(alice.request("/api/meal-plan", { method: "POST", body: { day: "2027-06-08", recipeId: soup.id, servings: 2 } }));
    expect(await amounts(list.id)).toEqual({ stock: "1 l" });
    await alice.request(`/api/meal-plan/${meal.id}`, { method: "PATCH", body: { servings: 6 } });
    expect(await amounts(list.id)).toEqual({ stock: "3 l" });
    await alice.request(`/api/meal-plan/${meal.id}`, { method: "PATCH", body: { day: "2027-06-09" } });
    expect(await amounts(list.id)).toEqual({ stock: "3 l" });
  });

  it("makes a grocery list when there isn't one, and keeps a private meal's groceries on a private list", async () => {
    await freshList();
    await clearLists();
    const stew = await makeRecipe(alice, "Stew", "household", [{ quantity: 500, unit: "g", name: "beef" }]);
    const shared = await json<Meal & { listId: string }>(
      bob.request("/api/meal-plan", { method: "POST", body: { day: "2027-06-15", recipeId: stew.id, servings: 2 } }),
    );
    const mine = await json<Meal & { listId: string }>(
      bob.request("/api/meal-plan", { method: "POST", body: { day: "2027-06-16", recipeId: stew.id, servings: 2, shared: false } }),
    );
    const lists = await json<{ id: string; name: string; visibility: string; ownerId: string }[]>(alice.request("/api/lists"));
    expect(lists.find((l) => l.id === shared.listId)).toMatchObject({ name: "Weekly groceries · 14–20 Jun", visibility: "household" });
    // Alice doesn't see Bob's private list at all.
    expect(lists.find((l) => l.id === mine.listId)).toBeUndefined();
    expect(await amounts(mine.listId, bob)).toEqual({ beef: "500 g" });
  });

  it("puts a private recipe's ingredients on the shared list when its owner plans it, without showing the recipe", async () => {
    const list = await freshList();
    const mine = await makeRecipe(alice, "Alice's curry", "private", [{ quantity: 1, unit: "tbsp", name: "secret spice" }]);
    await alice.request("/api/meal-plan", { method: "POST", body: { day: "2027-03-01", recipeId: mine.id } });
    const seen = await json<Meal[]>(bob.request("/api/meal-plan?from=2027-03-01&to=2027-03-01"));
    expect(seen[0]).toMatchObject({ title: "Alice's curry", recipeId: null });
    const [spice] = await listItems(list.id, bob);
    expect(spice!.sources).toMatchObject([{ label: "Alice's curry", quantity: 2, unit: "tbsp" }]);
    expect((await bob.request(`/api/recipes/${mine.id}`)).status).toBe(404);
  });

  it("leaves a private recipe's name off a shared list's breakdown", async () => {
    const list = await freshList();
    const mine = await makeRecipe(alice, "Alice's secret stew", "private", [{ quantity: 500, unit: "g", name: "beef" }]);
    await alice.request(`/api/recipes/${mine.id}/to-list`, { method: "POST", body: { listId: list.id, servings: 2 } });
    const [beefForBob] = await listItems(list.id, bob);
    expect(beefForBob!.sources).toMatchObject([{ source: "recipe", label: null, quantity: 500, unit: "g", addedByName: "alice" }]);
    const [beefForAlice] = await listItems(list.id);
    expect(beefForAlice!.sources[0]!.label).toBe("Alice's secret stew");
  });

  it("checks the range", async () => {
    expect((await alice.request("/api/meal-plan?from=2027-01-01&to=2027-06-01")).status).toBe(400);
    expect((await alice.request("/api/meal-plan?from=yesterday&to=today")).status).toBe(400);
  });
});
