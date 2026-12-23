import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";

import { household, signUp, type TestUser } from "./helpers";

/** One line per thing: typed items join it, its amount can be changed, and it stays in the aisle someone put it in. */
let alice: TestUser, bob: TestUser, stranger: TestUser;
let home: string;

beforeAll(async () => {
  [alice, bob, stranger] = await Promise.all([signUp("alice"), signUp("bob"), signUp("eve")]);
  home = await household([[alice, "owner"], [bob, "adult"]]);
  await household([[stranger, "owner"]]);
});

interface Item { id: string; text: string; quantity: number | null; unit: string | null; checked: boolean; aisle: string | null; adjustQuantity: number | null; sources: { source: string; quantity: number | null }[] }
type Ing = [number | null, string | null, string];

const json = async <T>(res: Promise<Response>) => (await (await res).json()) as T;
async function freshList(visibility = "household"): Promise<string> {
  for (const l of await json<{ id: string }[]>(alice.request("/api/lists"))) await alice.request(`/api/lists/${l.id}`, { method: "DELETE" });
  const shared = visibility === "household";
  const body = { name: "Groceries", kind: shared ? "household" : "personal", householdId: shared ? home : null, visibility };
  return (await json<{ id: string }>(alice.request("/api/lists", { method: "POST", body }))).id;
}
const items = async (l: string, who = alice) => (await json<{ items: Item[] }>(who.request(`/api/lists/${l}`))).items;
const lines = async (l: string) => (await items(l)).filter((i) => !i.checked).map((i) => `${i.quantity} ${i.unit} ${i.text}`).sort();
const type = (l: string, [quantity, unit, text]: Ing, who = alice, id: string = randomUUID()) =>
  who.request(`/api/lists/${l}/items`, { method: "POST", body: { id, text, quantity, unit } });
const edit = (l: string, id: string, body: unknown) => alice.request(`/api/lists/${l}/items/${id}`, { method: "PATCH", body });
const find = async (l: string, text: string) => (await items(l)).find((i) => i.text === text)!;
async function meal(day: string, ings: Ing[]) {
  const r = await json<{ id: string }>(alice.request("/api/recipes", {
    method: "POST",
    body: {
      title: "Stew", servings: 2, steps: ["Cook."], householdId: home, visibility: "household",
      ingredients: ings.map(([quantity, unit, name]) => ({ quantity, unit, name })),
    },
  }));
  return (await json<{ id: string }>(alice.request("/api/meal-plan", { method: "POST", body: { day, recipeId: r.id, servings: 2 } }))).id;
}
const unplan = (id: string) => alice.request(`/api/meal-plan/${id}`, { method: "DELETE" });

describe("typing something in", () => {
  it("joins the line for the same thing when the amounts add up", async () => {
    const l = await freshList();
    const m = await meal("2099-03-01", [[3, "piece", "onions"], [200, "g", "butter"]]);
    expect((await type(l, [2, "piece", "Onion"], bob)).status).toBe(200);
    await type(l, [1, "kg", "butter"]);
    await type(l, [1, "cup", "butter"]);
    expect(await lines(l)).toEqual(["1 cup butter", "1.2 kg butter", "5 piece onions"].sort());
    expect((await find(l, "onions")).sources.map((s) => [s.source, s.quantity])).toEqual([["meal_plan", 3], ["manual", 2]]);
    // The meal goes, what was typed stays.
    await unplan(m);
    expect(await lines(l)).toEqual(["1 cup butter", "1 kg butter", "2 piece onions"].sort());
  });

  it("counts once when an offline edit is sent twice, and never joins a ticked line", async () => {
    const l = await freshList();
    await type(l, [1, "l", "milk"]);
    const id = randomUUID();
    await type(l, [2, "l", "milk"], alice, id);
    expect((await type(l, [2, "l", "milk"], alice, id)).status).toBe(200);
    expect(await lines(l)).toEqual(["3 l milk"]);
    await edit(l, (await find(l, "milk")).id, { checked: true });
    await type(l, [1, "l", "milk"]);
    expect(await lines(l)).toEqual(["1 l milk"]);
  });

  it("keeps an item wanted for its own sake when it has no amount", async () => {
    const l = await freshList();
    const m = await meal("2099-03-02", [[4, "piece", "lemons"]]);
    await type(l, [null, null, "lemon"]);
    expect(await lines(l)).toEqual(["4 piece lemons"]);
    await unplan(m);
    expect(await lines(l)).toEqual(["null null lemons"]);
  });

  it("follows edits made on a device that didn't know the item had joined another", async () => {
    const l = await freshList();
    await type(l, [1, "l", "milk"], bob);
    const [mine, again] = [randomUUID(), randomUUID()];
    await type(l, [2, "l", "milk"], alice, mine);
    // Taking hers off leaves Bob's.
    expect((await alice.request(`/api/lists/${l}/items/${mine}`, { method: "DELETE" })).status).toBe(204);
    expect(await lines(l)).toEqual(["1 l milk"]);
    await type(l, [2, "l", "milk"], alice, again);
    expect((await edit(l, again, { checked: true })).status).toBe(200);
    expect(await lines(l)).toEqual([]);
  });

  it("doesn't take an id used on another list", async () => {
    const l = await freshList();
    const id = randomUUID();
    await type(l, [1, "piece", "leek"], alice, id);
    const other = (await json<{ id: string }>(alice.request("/api/lists", { method: "POST", body: { name: "Other", kind: "personal", householdId: null, visibility: "private" } }))).id;
    expect((await type(other, [1, "piece", "leek"], alice, id)).status).toBe(409);
    await type(other, [1, "piece", "leek"]);
    const part = randomUUID();
    await type(l, [1, "piece", "leek"], alice, part);
    expect((await type(other, [1, "piece", "leek"], alice, part)).status).toBe(409);
  });
});

describe("changing an amount", () => {
  it("stays when another meal adds to it or leaves", async () => {
    const l = await freshList();
    await meal("2099-04-01", [[600, "g", "chicken"]]);
    await edit(l, (await find(l, "chicken")).id, { quantity: 1, unit: "kg" });
    expect(await lines(l)).toEqual(["1 kg chicken"]);
    const second = await meal("2099-04-02", [[200, "g", "chicken"]]);
    const more = await find(l, "chicken");
    expect(more.quantity! * (more.unit === "kg" ? 1000 : 1)).toBeCloseTo(1200);
    await unplan(second);
    const back = await find(l, "chicken");
    expect(back.quantity! * (back.unit === "kg" ? 1000 : 1)).toBeCloseTo(1000);
  });

  it("goes with the last meal, and never hides what another meal needs", async () => {
    const l = await freshList();
    const a = await meal("2099-04-03", [[400, "g", "rice"]]);
    const b = await meal("2099-04-04", [[200, "g", "rice"]]);
    await edit(l, (await find(l, "rice")).id, { quantity: 400, unit: "g" });
    expect((await find(l, "rice")).adjustQuantity).toBe(-200);
    await unplan(a);
    expect(await lines(l)).toEqual(["200 g rice"]);
    expect((await find(l, "rice")).adjustQuantity).toBeNull();
    await edit(l, (await find(l, "rice")).id, { quantity: 1, unit: "kg" });
    await unplan(b);
    expect(await lines(l)).toEqual([]);
  });

  it("can be in other units, and another meal's need then shows beside it", async () => {
    const l = await freshList();
    await meal("2099-04-05", [[500, "g", "pasta"], [null, null, "salt"]]);
    await edit(l, (await find(l, "pasta")).id, { quantity: 2, unit: "packet" });
    await edit(l, (await find(l, "salt")).id, { quantity: 1, unit: "packet" });
    await meal("2099-04-06", [[300, "g", "pasta"], [1, "packet", "pasta"]]);
    expect(await lines(l)).toEqual(["1 packet salt", "3 packet pasta", "300 g pasta"]);
  });

  it("just changes something typed in", async () => {
    const l = await freshList();
    await type(l, [2, "piece", "limes"]);
    await edit(l, (await find(l, "limes")).id, { quantity: 5, unit: "piece" });
    await type(l, [1, "piece", "lime"]);
    expect(await lines(l)).toEqual(["6 piece limes"]);
    // Setting it back to what the parts add up to leaves nothing changed.
    await edit(l, (await find(l, "limes")).id, { quantity: 8, unit: "piece" });
    expect((await find(l, "limes")).adjustQuantity).toBe(2);
    await edit(l, (await find(l, "limes")).id, { quantity: 6, unit: "piece" });
    expect((await find(l, "limes")).adjustQuantity).toBeNull();
  });
});

describe("moving to another aisle", () => {
  const move = async (who: TestUser, l: string, text: string, aisle: string) =>
    who.request(`/api/lists/${l}/items/${(await find(l, text)).id}/aisle`, { method: "PUT", body: { aisle } });

  it("is remembered for the household, apart for cans", async () => {
    const l = await freshList();
    await type(l, [1, "piece", "tofu"]);
    await type(l, [2, "can", "tomatoes"]);
    await type(l, [3, "piece", "tomatoes"]);
    expect((await find(l, "tofu")).aisle).toBeNull();
    expect((await move(bob, l, "tofu", "Dairy and eggs")).status).toBe(200);
    const can = (await items(l)).find((i) => i.unit === "can")!;
    await alice.request(`/api/lists/${l}/items/${can.id}/aisle`, { method: "PUT", body: { aisle: "Household" } });
    const seen = await items(l);
    expect(seen.find((i) => i.text === "tofu")!.aisle).toBe("Dairy and eggs");
    expect(seen.filter((i) => i.text === "tomatoes").map((i) => [i.unit, i.aisle]).sort()).toEqual([["can", "Household"], ["piece", null]]);
    // Moved again, on a later list.
    const next = await freshList();
    await type(next, [2, "piece", "Tofu"]);
    expect((await find(next, "Tofu")).aisle).toBe("Dairy and eggs");
    await move(alice, next, "Tofu", "Frozen");
    expect((await find(next, "Tofu")).aisle).toBe("Frozen");
    expect((await move(alice, next, "Tofu", "Nowhere")).status).toBe(400);
    expect((await move(stranger, next, "Tofu", "Other")).status).toBe(404);
  });

  it("isn't remembered from a private list", async () => {
    const l = await freshList("private");
    await type(l, [1, "piece", "surprise present"]);
    expect((await move(alice, l, "surprise present", "Household")).status).toBe(400);
  });
});
