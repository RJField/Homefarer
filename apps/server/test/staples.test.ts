import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { BASE_STAPLES } from "@homefarer/shared";
import { setAi } from "../src/ai/current";
import { fakeAi, household, signUp, type TestUser } from "./helpers";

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

  it("match only their own names: Pepper isn't Black pepper", async () => {
    const list = await freshList();
    await addStaples(["Pepper"]);
    const steak = await makeRecipe("Steak", ["steak", "black pepper", "pepper", "extra virgin olive oil"]);
    await robin.request("/api/meal-plan", { method: "POST", body: { day: "2027-03-03", recipeId: steak.id, servings: 2 } });
    expect((await items(list.id)).map((i) => i.text).sort()).toEqual(["black pepper", "extra virgin olive oil", "steak"]);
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

interface ToConfirm {
  canAnswer: boolean;
  known: string[];
  rows: { key: string; name: string; answer: "staple" | "not_staple" | null }[];
  more: number;
  suggestedWith: "ai" | "none";
}

describe("the staples sheet", () => {
  let cook: TestUser, child: TestUser, home: string;
  beforeAll(async () => {
    [cook, child] = await Promise.all([signUp("cook"), signUp("child")]);
    home = await household([[cook, "owner"], [child, "child"]]);
  });
  afterEach(() => setAi(null));

  const recipeFor = (ingredients: string[]) =>
    json<{ id: string }>(
      cook.request("/api/recipes", {
        method: "POST",
        body: { title: "Pasta", servings: 2, steps: ["Cook."], householdId: home, visibility: "household", ingredients: ingredients.map((name) => ({ name, quantity: 1, unit: null })) },
      }),
    );
  const toConfirm = (user: TestUser, recipeId?: string) =>
    json<ToConfirm>(user.request(`/api/ingredients/to-confirm${recipeId ? `?recipeId=${recipeId}` : ""}`));
  const answer = (body: { staple?: string[]; notStaple?: string[] }, user = cook) => user.request("/api/ingredients/answers", { method: "POST", body });

  it("without AI, lists every new ingredient on Ignore, and stops asking once answered", async () => {
    await cook.request("/api/ingredients", { method: "POST", body: { names: ["Garlic"] } });
    const pasta = await recipeFor(["spaghetti", "garlic cloves", "black pepper", "parsley", "Black peppers"]);
    const sheet = await toConfirm(cook, pasta.id);
    expect(sheet).toEqual({
      canAnswer: true,
      known: ["Garlic"],
      rows: [
        { key: "spaghetti", name: "Spaghetti", answer: "not_staple" },
        { key: "black pepper", name: "Black pepper", answer: "not_staple" },
        { key: "parsley", name: "Parsley", answer: "not_staple" },
      ],
      more: 0,
      suggestedWith: "none",
    });

    expect((await answer({ staple: ["Black pepper"], notStaple: ["Spaghetti", "Parsley", "Black pepper"] }, child)).status).toBe(403);
    expect((await answer({})).status).toBe(400);
    const saved = await json<{ key: string; category: string }[]>(answer({ staple: ["Black pepper"], notStaple: ["Spaghetti", "Parsley"] }));
    expect(saved.map((e) => [e.key, e.category])).toEqual([
      ["black pepper", "staple"],
      ["garlic", "staple"],
      ["parsley", "not_staple"],
      ["spaghetti", "not_staple"],
    ]);
    const after = await toConfirm(cook, pasta.id);
    expect(after.rows).toEqual([]);
    expect(after.known).toEqual(["Garlic", "Black pepper"]);
  });

  it("with AI, starts on the AI's picks and leaves the ones it isn't sure of blank", async () => {
    const seen: string[] = [];
    setAi(fakeAi(async (text) => (seen.push(text), { staple: ["Cumin", "Made up"], notStaple: ["Lamb", "Cumin"] })));
    const stew = await recipeFor(["lamb", "cumin", "black pepper", "quince"]);
    const sheet = await toConfirm(cook, stew.id);
    // Only the unanswered names go to the AI.
    expect(seen).toEqual(["Lamb\nCumin\nQuince"]);
    expect(sheet.suggestedWith).toBe("ai");
    expect(sheet.rows).toEqual([
      { key: "lamb", name: "Lamb", answer: "not_staple" },
      { key: "cumin", name: "Cumin", answer: null },
      { key: "quince", name: "Quince", answer: null },
    ]);
  });

  it("falls back to Ignore for everything when the AI fails", async () => {
    setAi(fakeAi(async () => { throw new Error("down"); }));
    const stew = await recipeFor(["rabbit"]);
    const sheet = await toConfirm(cook, stew.id);
    expect(sheet.suggestedWith).toBe("none");
    expect(sheet.rows).toEqual([{ key: "rabbit", name: "Rabbit", answer: "not_staple" }]);
  });

  it("asks nobody but the owner, and only about recipes they can see", async () => {
    const pasta = await recipeFor(["tagliatelle"]);
    const sheet = await toConfirm(child, pasta.id);
    expect(sheet.canAnswer).toBe(false);
    expect(sheet.rows).toEqual([]);
    expect((await outsider.request(`/api/ingredients/to-confirm?recipeId=${pasta.id}`)).status).toBe(404);
    expect((await cook.request("/api/ingredients/to-confirm?recipeId=nope")).status).toBe(404);
  });

  it("reviews every recipe at once when no recipe is named", async () => {
    const sheet = await toConfirm(cook);
    expect(sheet.known).toEqual([]);
    expect(sheet.rows.map((r) => r.name)).toEqual(["Lamb", "Cumin", "Quince", "Rabbit", "Tagliatelle"]);
  });
});

describe("base staples", () => {
  it("are given to a new household, and follow its recipe language", async () => {
    const founder = await signUp("founder");
    const res = await founder.request("/api/auth/organization/create", { method: "POST", body: { name: "Founders", slug: `founders-${founder.id}` } });
    expect(res.status).toBe(200);
    const homeId = ((await res.json()) as { id: string }).id;
    const names = async () => (await categories(founder)).filter((c) => c.category === "staple").map((c) => c.name).sort();
    expect(await names()).toEqual([...BASE_STAPLES.en].sort());

    // Remove one and add one of their own: those stay as they are.
    await founder.request("/api/ingredients/garlic", { method: "DELETE" });
    await addStaples(["Cumin"], founder);
    const set = await founder.request(`/api/household/${homeId}/settings`, { method: "PUT", body: { recipeLanguage: "de" } });
    expect(set.status).toBe(200);
    const german = await names();
    expect(german).toContain("Salz");
    expect(german).toContain("Cumin");
    expect(german).not.toContain("Knoblauch");
    expect(german).not.toContain("Salt");
    expect(german).toHaveLength(BASE_STAPLES.en.length);
  });

  it("aren't given to households made any other way", async () => {
    expect((await categories(outsider)).filter((c) => c.category === "staple")).toEqual([]);
  });
});
