import { readFileSync } from "node:fs";
import type { RecipeDraft, RenamedIngredient } from "@homefarer/shared";
import { asc, eq, sql } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { setAi } from "../src/ai/current";
import { settleNames, type AiRecipe } from "../src/ai/recipe-format";
import { app } from "../src/app";
import { db } from "../src/db";
import { listItem, listItemContribution, mealPlanEntry, purchase, recipe, recipeIngredient, shoppingList } from "../src/db/schema";
import { recipePdf } from "../src/recipes/cookbook";
import { fakeAi, household, signUp, type TestUser } from "./helpers";

/** Ingredients get the household's own names and real units when a recipe comes in. */
let alice: TestUser, bob: TestUser, stranger: TestUser;
let home: string;

beforeAll(async () => {
  [alice, bob, stranger] = await Promise.all([signUp("alice"), signUp("bob"), signUp("eve")]);
  home = await household([[alice, "owner"], [bob, "adult"]]);
  await household([[stranger, "owner"]]);
});
afterEach(() => setAi(null));

const ing = (name: string, quantity: number | null = 1, unit: string | null = null) => ({ quantity, unit, name, note: null, group: null });
const save = (who: TestUser, title: string, names: string[], visibility = "household") =>
  who.request("/api/recipes", {
    method: "POST",
    body: { title, servings: 2, ingredients: names.map((n) => ing(n)), steps: ["Cook."], householdId: home, visibility },
  });
const names = async (who: TestUser) => (await (await who.request("/api/recipes/ingredient-names")).json()) as string[];

const base: AiRecipe = {
  title: "Noodles", description: null, servings: 2, prepMinutes: null, cookMinutes: null, prepSteps: ["Slice the spring onions."],
  steps: ["Fry the garlic."], tags: [], ingredients: [],
};
async function importPdf(who: TestUser) {
  const bytes = await recipePdf({ ...base, sourceUrl: null, ingredients: [ing("scallions")] } as never);
  const form = new FormData();
  form.append("file", new File([new Uint8Array(bytes)], "r.pdf", { type: "application/pdf" }));
  const res = await app.request("/api/recipes/import/pdf", { method: "POST", headers: { Cookie: who.cookie, Origin: "http://localhost:3000" }, body: form });
  expect(res.status).toBe(200);
  return (await res.json()) as RecipeDraft & { importedWith: string; renamed: RenamedIngredient[] };
}

describe("the household's ingredient names", () => {
  it("come most used first, once each, and only from recipes the person can see", async () => {
    await save(alice, "A", ["spring onions", "olive oil"]);
    await save(alice, "B", ["Spring onion", "olive oil"]);
    await save(alice, "C", ["olive oil"]);
    await save(bob, "Secret", ["truffle"], "private");
    await alice.request("/api/ingredients", { method: "POST", body: { names: ["Olive oil", "Soy sauce"], category: "staple" } });
    const seen = await names(alice);
    expect(seen.slice(0, 2)).toEqual(["olive oil", expect.stringMatching(/^spring onions?$/i)]);
    expect(seen).toContain("Soy sauce");
    expect(seen.filter((n) => /olive oil/i.test(n))).toHaveLength(1);
    expect(seen).not.toContain("truffle");
    expect(await names(bob)).toContain("truffle");
    expect(await names(stranger)).not.toContain("olive oil");
  });
});

describe("importing with AI", () => {
  it("sends the names, and says which ingredients got one of them", async () => {
    const asked: string[] = [];
    setAi(fakeAi(async (text, system) => {
      asked.push(system, text);
      return { ...base, ingredients: [
        { ...ing("spring onions", 4), insteadOf: "scallions" },
        { ...ing("garlic", 3, "clove"), insteadOf: null },
        { ...ing("black pepper", 1), insteadOf: "red pepper" },
      ] };
    }));
    const draft = await importPdf(alice);
    expect(asked[0]).toMatch(/Known names:/);
    expect(asked[1]).toMatch(/<known-names>\n[^<]*olive oil/);
    expect(asked[1]).not.toMatch(/truffle/);
    expect(draft.renamed).toEqual([{ from: "scallions", to: "spring onions" }]);
    // "Black pepper" isn't a name of theirs, so the recipe's own word stands.
    expect(draft.ingredients.map((i) => [i.quantity, i.unit, i.name])).toEqual([
      [4, null, "spring onions"], [3, "clove", "garlic"], [1, null, "red pepper"],
    ]);
  });

  it("asks for nothing extra when the household has no names yet", async () => {
    const fresh = await signUp("fresh");
    const asked: string[] = [];
    setAi(fakeAi(async (text, system) => (asked.push(system + text), { ...base, ingredients: [ing("scallions")] })));
    expect((await importPdf(fresh)).renamed).toEqual([]);
    expect(asked[0]).not.toMatch(/known-names/i);
  });

  it("doesn't call a plural or a size word a rename", () => {
    const { answer, renamed } = settleNames({ ...base, ingredients: [{ ...ing("onion"), insteadOf: "large onions" }] }, ["onion"]);
    expect(renamed).toEqual([]);
    expect(answer.ingredients[0]!.name).toBe("large onions");
  });
});

describe("cloves and cans from before they were units", () => {
  it("moves them out of the name everywhere at once", async () => {
    const statements = readFileSync(new URL("../drizzle/0061_counted_units.sql", import.meta.url), "utf8").split("--> statement-breakpoint");
    const undo = new Error("undo");
    await db.transaction(async (tx) => {
      const [r] = await tx.insert(recipe).values({ title: "Old", servings: 2, ownerId: alice.id }).returning();
      const old: [string, number | null, string | null][] = [
        ["cloves garlic", 3, null], ["garlic cloves", 2, "piece"], ["tins of chickpeas", 2, null], ["Prise(n) Zimt", 1, null], ["Pck. Backpulver", 1, null],
        ["whole cloves", 6, "piece"], ["cloves", 5, "piece"], ["leaf spinach", 200, "g"], ["pinch salt", null, null], ["eggs", 2, "piece"],
      ];
      await tx.insert(recipeIngredient).values(old.map(([name, quantity, unit], position) => ({ recipeId: r!.id, position, name, quantity, unit: unit as "g" | null })));
      const [l] = await tx.insert(shoppingList).values({ name: "L", kind: "personal", ownerId: alice.id }).returning();
      const items = await tx.insert(listItem).values([
        { listId: l!.id, text: "clove garlic", quantity: 3, unit: "piece", source: "meal_plan" as const },
        { listId: l!.id, text: "can openers", quantity: 2, unit: "piece", source: "manual" as const },
        { listId: l!.id, text: "cans tuna", quantity: 2, unit: "piece", source: "manual" as const },
      ]).returning();
      await tx.insert(listItemContribution).values({ listItemId: items[0]!.id, source: "meal_plan", quantity: 2.5, unit: "piece" });
      const [m] = await tx.insert(mealPlanEntry).values({
        ownerId: alice.id, day: "2099-02-01", slot: "dinner", title: "Old", servings: 2, skipKeys: ["clove garlic", "salt"],
        bought: [{ text: "cans tuna", quantity: 2, unit: "piece" }, { text: "salt", quantity: null, unit: null }],
      }).returning();
      const [p] = await tx.insert(purchase).values({ householdId: home, listItemId: items[0]!.id, key: "garlic", name: "cloves garlic", quantity: 3, unit: "piece" }).returning();

      for (const s of statements) await tx.execute(sql.raw(s));

      const rows = await tx.select().from(recipeIngredient).where(eq(recipeIngredient.recipeId, r!.id)).orderBy(asc(recipeIngredient.position));
      expect(rows.map((i) => [i.quantity, i.unit, i.name])).toEqual([
        [3, "clove", "garlic"], [2, "clove", "garlic"], [2, "can", "chickpeas"], [1, "prise", "Zimt"], [1, "päckchen", "Backpulver"],
        [6, "piece", "whole cloves"], [5, "piece", "cloves"], [200, "g", "leaf spinach"], [null, null, "pinch salt"], [2, "piece", "eggs"],
      ]);
      const lines = await tx.select().from(listItem).where(eq(listItem.listId, l!.id));
      expect(lines.map((i) => `${i.quantity} ${i.unit} ${i.text}`).sort()).toEqual(["2 can tuna", "2 piece can openers", "3 clove garlic"]);
      const [part] = await tx.select().from(listItemContribution).where(eq(listItemContribution.listItemId, items[0]!.id));
      expect([part!.quantity, part!.unit]).toEqual([2.5, "clove"]);
      const [meal] = await tx.select().from(mealPlanEntry).where(eq(mealPlanEntry.id, m!.id));
      expect(meal!.skipKeys).toEqual(["clove garlic", "salt", "garlic"]);
      expect(meal!.bought).toEqual([{ text: "tuna", quantity: 2, unit: "can" }, { text: "salt", quantity: null, unit: null }]);
      const [b] = await tx.select().from(purchase).where(eq(purchase.id, p!.id));
      expect([b!.unit, b!.name]).toEqual(["clove", "garlic"]);
      throw undo;
    }).catch((e) => {
      if (e !== undo) throw e;
    });
  });
});

describe("a grocery list", () => {
  it("adds cloves up across recipes, and buys whole cans", async () => {
    const body = { name: "G", kind: "personal", visibility: "private", householdId: null };
    const l = (await (await alice.request("/api/lists", { method: "POST", body })).json()) as { id: string };
    for (const [n, cans] of [[3, 0.5], [2, 0.5]] as const) {
      const r = (await (await alice.request("/api/recipes", {
        method: "POST",
        body: { title: "x", servings: 2, ingredients: [ing("garlic", n, "clove"), ing("tomatoes", cans, "can")], steps: ["Cook."], householdId: null, visibility: "private" },
      })).json()) as { id: string };
      expect((await alice.request(`/api/recipes/${r.id}/to-list`, { method: "POST", body: { listId: l.id, servings: 2 } })).ok).toBe(true);
    }
    const got = (await (await alice.request(`/api/lists/${l.id}`)).json()) as { items: { text: string; quantity: number; unit: string }[] };
    expect(got.items.map((i) => `${i.quantity} ${i.unit} ${i.text}`).sort()).toEqual(["1 can tomatoes", "5 clove garlic"]);
  });
});
