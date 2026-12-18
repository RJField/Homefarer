import { beforeAll, describe, expect, it } from "vitest";
import { household, signUp, type TestUser } from "./helpers";

let robin: TestUser, kid: TestUser, outsider: TestUser;
let homeId: string;

beforeAll(async () => {
  [robin, kid, outsider] = await Promise.all([signUp("robin"), signUp("kid"), signUp("eve")]);
  homeId = await household([[robin, "owner"], [kid, "child"]]);
  await household([[outsider, "owner"]]);
});

async function json<T>(res: Promise<Response>): Promise<T> {
  return (await (await res).json()) as T;
}

interface Category { key: string; name: string; category: string }
interface Item { id: string; text: string; checked: boolean }
interface Checkin {
  id: string;
  list: { id: string } | null;
  messages: { authorId: string | null; body: string }[];
  staples: { items: { key: string; name: string; meals: string[]; onList: boolean }[]; checkedBy: string | null };
}

const categories = (user: TestUser = robin) => json<Category[]>(user.request("/api/ingredients"));
const addStaples = (names: string[], user: TestUser = robin) => user.request("/api/ingredients", { method: "POST", body: { names } });

async function freshList() {
  for (const l of await json<{ id: string }[]>(robin.request("/api/lists"))) await robin.request(`/api/lists/${l.id}`, { method: "DELETE" });
  const body = { name: "Weekly groceries", kind: "household", householdId: homeId, visibility: "household" };
  return json<{ id: string }>(robin.request("/api/lists", { method: "POST", body }));
}

const items = async (listId: string) => (await json<{ items: Item[] }>(robin.request(`/api/lists/${listId}`))).items;

async function makeRecipe(title: string, ingredients: string[], visibility: "household" | "private" = "household") {
  return json<{ id: string }>(
    robin.request("/api/recipes", {
      method: "POST",
      body: {
        title, servings: 2, steps: ["Cook."], householdId: visibility === "household" ? homeId : null, visibility,
        ingredients: ingredients.map((name) => ({ name, quantity: 1, unit: null })),
      },
    }),
  );
}

describe("staples", () => {
  it("are seen by the whole household, changed only by the owner, and nobody else's", async () => {
    expect((await addStaples(["olive oil", "Garlic"], kid)).status).toBe(403);
    expect((await addStaples(["olive oil", "Garlic"])).status).toBe(201);
    expect((await categories(kid)).map((c) => [c.name, c.key, c.category])).toEqual([
      ["Garlic", "garlic", "staple"],
      ["Olive oil", "olive oil", "staple"],
    ]);
    expect(await categories(outsider)).toEqual([]);
    expect((await kid.request("/api/ingredients/garlic", { method: "DELETE" })).status).toBe(403);
    // An outsider removing "garlic" only touches their own household.
    expect((await outsider.request("/api/ingredients/garlic", { method: "DELETE" })).status).toBe(204);
    expect(await categories()).toHaveLength(2);
    // The same thing twice stays one entry.
    await addStaples(["garlic cloves"]);
    expect(await categories()).toHaveLength(2);
  });

  it("stay off the grocery list when a meal is planned, unless picked to buy", async () => {
    const list = await freshList();
    const pasta = await makeRecipe("Pasta", ["spaghetti", "olive oil", "garlic cloves", "tomatoes"]);
    await robin.request("/api/meal-plan", { method: "POST", body: { day: "2027-03-01", recipeId: pasta.id, servings: 2 } });
    expect((await items(list.id)).map((i) => i.text).sort()).toEqual(["spaghetti", "tomatoes"]);

    const list2 = await freshList();
    await robin.request("/api/meal-plan", { method: "POST", body: { day: "2027-03-02", recipeId: pasta.id, servings: 2, buyStaples: [1] } });
    expect((await items(list2.id)).map((i) => i.text).sort()).toEqual(["olive oil", "spaghetti", "tomatoes"]);
  });
});

describe("the weekly check-in", () => {
  // A Monday with nothing else planned.
  const week = "2027-05-03";

  it("asks about the staples this week's recipes use, and puts the low ones on the list", async () => {
    await freshList();
    await addStaples(["Rice", "Flour"]);
    const curry = await makeRecipe("Curry", ["rice", "olive oil", "chickpeas"]);
    const secret = await makeRecipe("Secret cake", ["flour"], "private");
    await robin.request("/api/meal-plan", { method: "POST", body: { day: "2027-05-04", recipeId: curry.id, servings: 2 } });
    // Next week's meal doesn't count.
    await robin.request("/api/meal-plan", { method: "POST", body: { day: "2027-05-11", recipeId: secret.id, servings: 2 } });

    const c = await json<Checkin>(robin.request(`/api/checkins/current?week=${week}`));
    expect(c.messages[0]!.body).toContain("Staples stay off the list");
    expect(c.staples.items.map((s) => [s.name, s.meals])).toEqual([
      ["Rice", ["Curry"]],
      ["Olive oil", ["Curry"]],
    ]);
    expect(c.staples.checkedBy).toBeNull();

    const after = await json<Checkin>(kid.request(`/api/checkins/${c.id}/staples`, { method: "POST", body: { low: ["rice"] } }));
    expect(after.messages.slice(-2).map((m) => m.body)).toEqual(["Running low on rice.", "Put rice on Weekly groceries."]);
    expect(after.staples.checkedBy).toBe("kid");
    expect(after.staples.items.find((s) => s.key === "rice")!.onList).toBe(true);
    expect((await items(after.list!.id)).map((i) => i.text)).toContain("Rice");

    // Asking again doesn't put it on twice.
    const again = await json<Checkin>(robin.request(`/api/checkins/${c.id}/staples`, { method: "POST", body: { low: ["rice"] } }));
    expect(again.messages.at(-1)!.body).toBe("Rice is on Weekly groceries already.");
    expect((await items(after.list!.id)).filter((i) => i.text === "Rice")).toHaveLength(1);

    const stocked = await json<Checkin>(robin.request(`/api/checkins/${c.id}/staples`, { method: "POST", body: { low: [] } }));
    expect(stocked.messages.slice(-2).map((m) => m.body)).toEqual([
      "The staples for this week's meals are all stocked.",
      "Thanks, nothing to add.",
    ]);
  });

  it("only lets the household answer", async () => {
    const c = await json<Checkin>(robin.request(`/api/checkins/current?week=${week}`));
    expect((await outsider.request(`/api/checkins/${c.id}/staples`, { method: "POST", body: { low: [] } })).status).toBe(404);
  });
});
