import { beforeAll, describe, expect, it } from "vitest";
import { household, signUp, type TestUser } from "./helpers";

let robin: TestUser, alex: TestUser, kid: TestUser, outsider: TestUser;
let homeId: string;

beforeAll(async () => {
  [robin, alex, kid, outsider] = await Promise.all([signUp("robin"), signUp("alex"), signUp("kid"), signUp("eve")]);
  homeId = await household([[robin, "owner"], [alex, "adult"], [kid, "child"]]);
  await household([[outsider, "owner"]]);
});

async function json<T>(res: Promise<Response>): Promise<T> {
  return (await (await res).json()) as T;
}

interface PantryItem { id: string; name: string; quantity: number | null; unit: string | null; staple: boolean; inStock: boolean; useBy: string | null }
interface Item { id: string; text: string; quantity: number | null; unit: string | null; checked: boolean }

const pantry = (user: TestUser = robin) => json<PantryItem[]>(user.request("/api/pantry"));
const add = (body: object, user: TestUser = robin) => user.request("/api/pantry", { method: "POST", body });

async function clearPantry() {
  for (const p of await pantry()) await robin.request(`/api/pantry/${p.id}`, { method: "DELETE" });
}

async function freshList(user: TestUser = robin) {
  for (const l of await json<{ id: string }[]>(user.request("/api/lists"))) await user.request(`/api/lists/${l.id}`, { method: "DELETE" });
  const body = { name: "Weekly groceries", kind: "household", householdId: homeId, visibility: "household" };
  return json<{ id: string }>(user.request("/api/lists", { method: "POST", body }));
}

const items = async (listId: string, user: TestUser = robin) => (await json<{ items: Item[] }>(user.request(`/api/lists/${listId}`))).items;

describe("pantry", () => {
  it("is shared with the whole household, children included, and nobody else", async () => {
    await clearPantry();
    expect((await add({ name: "Rice", quantity: 1, unit: "kg" }, kid)).status).toBe(201);
    expect((await pantry(alex)).map((p) => p.name)).toEqual(["Rice"]);
    expect(await pantry(outsider)).toEqual([]);
    const [rice] = await pantry();
    expect((await outsider.request(`/api/pantry/${rice!.id}`, { method: "DELETE" })).status).toBe(204);
    expect(await pantry()).toHaveLength(1);
  });

  it("keeps one line per thing and tops it up", async () => {
    await clearPantry();
    await add({ name: "Rice", quantity: 500, unit: "g" });
    await add({ name: "rice", quantity: 1, unit: "kg" });
    await add({ name: "Tomatoes", quantity: 2 });
    await add({ name: "tomato", quantity: 3 });
    const rows = await pantry();
    expect(rows.map((r) => [r.name, r.quantity, r.unit])).toEqual([
      ["Rice", 1.5, "kg"],
      ["Tomatoes", 5, null],
    ]);
  });

  it("won't rename one line into another", async () => {
    await clearPantry();
    await add({ name: "Rice" });
    const bean = await json<PantryItem>(add({ name: "Beans" }));
    expect((await alex.request(`/api/pantry/${bean.id}`, { method: "PATCH", body: { name: "rice" } })).status).toBe(409);
    expect((await alex.request(`/api/pantry/${bean.id}`, { method: "PATCH", body: { name: "Black beans", useBy: "2027-01-05" } })).status).toBe(200);
    expect((await pantry()).find((p) => p.id === bean.id)).toMatchObject({ name: "Black beans", useBy: "2027-01-05" });
  });

  it("puts a used-up staple on the grocery list and keeps it, out of stock", async () => {
    await clearPantry();
    const list = await freshList();
    const milk = await json<PantryItem>(add({ name: "Milk", quantity: 1, unit: "l", staple: true }));
    const chives = await json<PantryItem>(add({ name: "Chives" }));
    const used = await json<{ item: PantryItem; listName: string }>(alex.request(`/api/pantry/${milk.id}/used-up`, { method: "POST" }));
    expect(used.listName).toBe("Weekly groceries");
    expect(used.item).toMatchObject({ inStock: false, quantity: null });
    // Twice doesn't put it on twice.
    await alex.request(`/api/pantry/${milk.id}/used-up`, { method: "POST" });
    expect((await items(list.id)).map((i) => i.text)).toEqual(["Milk"]);
    await alex.request(`/api/pantry/${chives.id}/used-up`, { method: "POST" });
    expect((await pantry()).map((p) => p.name)).toEqual(["Milk"]);
  });

  it("moves ticked things from the list into the pantry when put away", async () => {
    await clearPantry();
    const list = await freshList();
    const milk = await json<PantryItem>(add({ name: "Milk", staple: true }));
    await robin.request(`/api/pantry/${milk.id}/used-up`, { method: "POST" });
    for (const text of ["Oat milk", "Eggs"]) await robin.request(`/api/lists/${list.id}/items`, { method: "POST", body: { text } });
    await robin.request(`/api/lists/${list.id}/items`, { method: "POST", body: { text: "Flour", quantity: 1, unit: "kg" } });
    const all = await items(list.id);
    // The staple that ran out is already on the list.
    expect(all.map((i) => i.text).sort()).toEqual(["Eggs", "Flour", "Milk", "Oat milk"]);
    const byName = Object.fromEntries(all.map((i) => [i.text, i]));
    for (const name of ["Milk", "Flour", "Eggs"]) {
      await alex.request(`/api/lists/${list.id}/items/${byName[name]!.id}`, { method: "PATCH", body: { checked: true } });
    }
    const res = await json<{ putAway: number }>(
      alex.request("/api/pantry/put-away", {
        method: "POST",
        // Oat milk isn't ticked, so it stays.
        body: { itemIds: [byName.Milk!.id, byName.Flour!.id, byName["Oat milk"]!.id] },
      }),
    );
    expect(res.putAway).toBe(2);
    expect((await items(list.id)).map((i) => i.text).sort()).toEqual(["Eggs", "Oat milk"]);
    const rows = await pantry();
    expect(rows.map((r) => [r.name, r.quantity, r.unit, r.inStock])).toEqual([
      ["Flour", 1, "kg", true],
      ["Milk", null, null, true],
    ]);
  });

  it("doesn't put away things from lists the person can't change", async () => {
    await clearPantry();
    const mine = await json<{ id: string }>(
      robin.request("/api/lists", { method: "POST", body: { name: "Mine", kind: "personal", householdId: null, visibility: "private" } }),
    );
    const item = await json<Item>(robin.request(`/api/lists/${mine.id}/items`, { method: "POST", body: { text: "Gift" } }));
    await robin.request(`/api/lists/${mine.id}/items/${item.id}`, { method: "PATCH", body: { checked: true } });
    const res = await json<{ putAway: number }>(alex.request("/api/pantry/put-away", { method: "POST", body: { itemIds: [item.id] } }));
    expect(res.putAway).toBe(0);
    expect(await items(mine.id)).toHaveLength(1);
    expect(await pantry()).toEqual([]);
  });
});

describe("planning from the pantry", () => {
  it("leaves what the pantry has enough of off the grocery list", async () => {
    await clearPantry();
    const list = await freshList();
    const recipe = await json<{ id: string }>(
      robin.request("/api/recipes", {
        method: "POST",
        body: {
          title: "Pancakes", servings: 2, steps: ["Mix.", "Fry."], householdId: homeId, visibility: "household",
          ingredients: [
            { name: "flour", quantity: 200, unit: "g" },
            { name: "eggs", quantity: 2, unit: null },
            { name: "milk", quantity: 300, unit: "ml" },
            { name: "salt", quantity: null, unit: null },
          ],
        },
      }),
    );
    await add({ name: "Flour", quantity: 1, unit: "kg" });
    await add({ name: "Eggs", quantity: 3 });
    await add({ name: "Salt" });
    // 4 servings: 400 g flour (have 1 kg), 4 eggs (have 3), 600 ml milk (none).
    const res = await robin.request("/api/meal-plan", {
      method: "POST",
      body: { day: "2027-02-01", slot: "breakfast", recipeId: recipe.id, servings: 4, fromPantry: true },
    });
    expect(res.status).toBe(201);
    expect((await items(list.id)).map((i) => i.text).sort()).toEqual(["eggs", "milk"]);
  });

  it("uses the full list without fromPantry", async () => {
    const list = await freshList();
    const recipe = await json<{ id: string }>(
      robin.request("/api/recipes", {
        method: "POST",
        body: {
          title: "Toast", servings: 1, steps: ["Toast."], householdId: homeId, visibility: "household",
          ingredients: [{ name: "flour", quantity: 10, unit: "g" }],
        },
      }),
    );
    await robin.request("/api/meal-plan", { method: "POST", body: { day: "2027-02-02", recipeId: recipe.id, servings: 1 } });
    expect((await items(list.id)).map((i) => i.text)).toEqual(["flour"]);
  });
});
