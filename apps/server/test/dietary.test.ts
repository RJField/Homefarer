import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";

import { asUser } from "../src/db/request";
import { dietaryNeed } from "../src/db/schema";
import { household, signUp, type TestUser } from "./helpers";

type Needs = { groups: { key: string; strict: boolean }[]; ingredients: { name: string; strict: boolean }[] };
type Conflict = { userId: string; name: string; group: string | null; label: string; strict: boolean; ingredients: string[] };
type Me = { user: { dietary: Needs }; households: { id: string; members: { userId: string; dietary: Needs }[] }[] };
type Meal = { id: string; title: string; conflicts: Conflict[] };

async function json<T>(res: Promise<Response>): Promise<T> {
  return (await (await res).json()) as T;
}

let robin: TestUser, sam: TestUser, kid: TestUser, outsider: TestUser;
let home: string;
const week = "from=2027-02-01&to=2027-02-07";

async function recipe(user: TestUser, title: string, ingredients: string[], visibility: "private" | "household" = "household") {
  return json<{ id: string }>(
    user.request("/api/recipes", {
      method: "POST",
      body: { title, servings: 2, ingredients: ingredients.map((name) => ({ name })), steps: ["Cook."], householdId: home, visibility },
    }),
  );
}

async function plan(user: TestUser, body: object) {
  return json<Meal>(user.request("/api/meal-plan", { method: "POST", body: { day: "2027-02-02", slot: "dinner", servings: 2, ...body } }));
}

beforeAll(async () => {
  [robin, sam, kid, outsider] = await Promise.all([signUp("Robin"), signUp("Sam"), signUp("Alex"), signUp("Eve")]);
  home = await household([[robin, "owner"], [sam, "adult"], [kid, "child"]]);
  await household([[outsider, "owner"]]);
});

describe("dietary needs on a profile", () => {
  it("starts empty", async () => {
    const me = await json<Me>(sam.request("/api/me"));
    expect(me.user.dietary).toEqual({ groups: [], ingredients: [] });
  });

  it("saves groups and single ingredients, and the household sees them", async () => {
    const res = await sam.request("/api/me/dietary", {
      method: "PUT",
      body: { groups: [{ key: "gluten" }, { key: "vegetarian", strict: false }], ingredients: [{ name: "Mushrooms" }] },
    });
    expect(res.status).toBe(200);
    const saved = { groups: [{ key: "gluten", strict: true }, { key: "vegetarian", strict: false }], ingredients: [{ name: "Mushrooms", strict: false }] };
    expect((await json<Me>(sam.request("/api/me"))).user.dietary).toEqual(saved);
    const robinSees = await json<Me>(robin.request("/api/me"));
    expect(robinSees.households[0]!.members.find((m) => m.userId === sam.id)!.dietary).toEqual(saved);
    await kid.request("/api/me/dietary", { method: "PUT", body: { groups: [{ key: "peanut" }] } });
  });

  it("refuses groups it doesn't know", async () => {
    expect((await sam.request("/api/me/dietary", { method: "PUT", body: { groups: [{ key: "paleo" }] } })).status).toBe(400);
    expect((await sam.request("/api/me/dietary", { method: "PUT", body: "nonsense" })).status).toBe(400);
  });

  it("is only visible to people who share a household, and only changed by its owner", async () => {
    expect(await asUser(outsider.id, (tx) => tx.select().from(dietaryNeed).where(eq(dietaryNeed.userId, sam.id)))).toEqual([]);
    expect(await asUser(robin.id, (tx) => tx.select().from(dietaryNeed).where(eq(dietaryNeed.userId, sam.id)))).toHaveLength(1);
    const changed = await asUser(robin.id, (tx) =>
      tx.update(dietaryNeed).set({ needs: { groups: [], ingredients: [] } }).where(eq(dietaryNeed.userId, sam.id)).returning(),
    );
    expect(changed).toEqual([]);
    await expect(asUser(robin.id, (tx) => tx.insert(dietaryNeed).values({ userId: outsider.id, needs: { groups: [], ingredients: [] } }))).rejects.toThrow();
  });
});

describe("meal plan conflicts", () => {
  it("shows who a shared meal clashes with, and why", async () => {
    const r = await recipe(robin, "Satay noodles", ["egg noodles", "peanut butter", "soy sauce", "chicken breast", "lime"]);
    await plan(robin, { recipeId: r.id, shared: true });
    const meals = await json<Meal[]>(robin.request(`/api/meal-plan?${week}`));
    const c = meals.find((m) => m.title === "Satay noodles")!.conflicts;
    const byPerson = (id: string) => c.filter((x) => x.userId === id).map((x) => [x.label, x.strict, x.ingredients]);
    expect(byPerson(sam.id)).toEqual([
      ["gluten", true, ["egg noodles", "soy sauce"]],
      ["meat or fish", false, ["chicken breast"]],
    ]);
    expect(byPerson(kid.id)).toEqual([["peanuts", true, ["peanut butter"]]]);
    expect(byPerson(robin.id)).toEqual([]);
    expect(c.find((x) => x.userId === sam.id)!.name).toBe("Sam");
  });

  it("checks a private meal only against its owner", async () => {
    const r = await recipe(robin, "Mushroom risotto", ["arborio rice", "mushrooms", "parmesan"], "private");
    const meal = await plan(robin, { recipeId: r.id, shared: false });
    expect(meal.conflicts).toEqual([]);
    const mine = await plan(sam, { title: "Mushroom toast", shared: false });
    // No recipe: the title is checked.
    expect(mine.conflicts.map((x) => x.label)).toEqual(["Mushrooms"]);
  });

  it("updates when someone changes their needs", async () => {
    await robin.request("/api/me/dietary", { method: "PUT", body: { ingredients: [{ name: "lime", strict: true }] } });
    const meals = await json<Meal[]>(sam.request(`/api/meal-plan?${week}`));
    const c = meals.find((m) => m.title === "Satay noodles")!.conflicts;
    expect(c.find((x) => x.userId === robin.id)).toMatchObject({ label: "lime", strict: true, ingredients: ["lime"] });
  });

  it("warns on a recipe's page about who in the family it clashes with", async () => {
    const r = await recipe(sam, "Prawn pasta", ["spaghetti", "prawns", "garlic"]);
    const seen = await json<{ conflicts: Conflict[] }>(robin.request(`/api/recipes/${r.id}`));
    expect(seen.conflicts.map((x) => [x.name, x.label])).toEqual([["Sam", "gluten"], ["Sam", "meat or fish"]]);
  });
});
