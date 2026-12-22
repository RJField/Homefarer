import type { BuildTurn, BuiltRecipe } from "@homefarer/shared";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { setAi } from "../src/ai/current";
import { AiUnavailable } from "../src/ai/provider";
import { needsForAi } from "../src/ai/recipe-builder";
import { sql } from "../src/db";
import { fakeAi, household, signUp, type TestUser } from "./helpers";

let robin: TestUser, sam: TestUser, householdId: string;
beforeAll(async () => {
  robin = await signUp("Robin");
  sam = await signUp("Samwise");
  householdId = await household([[robin, "owner"], [sam, "adult"]]);
  await sam.request("/api/me/dietary", { method: "PUT", body: { groups: [{ key: "no_pork", strict: true }], ingredients: [{ name: "Coriander", strict: false }] } });
});
afterEach(() => setAi(null));

const idea = (title: string, ingredients: string[], missing: string[] = []) => ({ title, pitch: "Yum.", minutes: 30, ingredients, missing });
const asks = { closeness: 40, question: "Cosy or fresh?", options: ["Cosy", "Fresh", "Cosy"], ideas: [] };
const guesses = { closeness: 90, question: "", options: [], ideas: [idea("Bacon pasta", ["bacon", "pasta"], ["cream"]), idea("Tomato rice", ["rice"]), idea("Garlic soup", ["garlic"])] };
const recipe = {
  title: "Bacon pasta", description: null, servings: 2, prepMinutes: 5, cookMinutes: 15,
  ingredients: [{ quantity: 200, unit: "g", name: "bacon", note: null, group: null }],
  prepSteps: ["Dice the bacon."], steps: ["Fry the bacon."], tags: ["Pasta"],
};

async function turn(body: object, who = robin) {
  const res = await who.request("/api/recipe-builder/turn", { method: "POST", body });
  return { status: res.status, body: (await res.json()) as BuildTurn & { code?: string } };
}

describe("building a recipe", () => {
  it("asks a question, and says when an answer clashes with someone's needs without stopping", async () => {
    const seen: string[] = [];
    setAi(fakeAi(async (text) => (seen.push(text), asks)));
    const { status, body } = await turn({ start: "craving", turns: [{ question: "What are you hungry for?", answer: "something with bacon" }], asked: 1 });
    expect(status).toBe(200);
    expect(body.question).toEqual({ text: "Cosy or fresh?", options: ["Cosy", "Fresh"] });
    expect(body.ideas).toEqual([]);
    expect(body.headsUp).toMatchObject([{ userId: sam.id, name: "Samwise", label: "pork", ingredients: ["bacon"] }]);
    // The AI gets the needs, but not whose they are.
    expect(seen[0]).toContain("No pork");
    expect(seen[0]).toContain("no coriander (a preference)");
    expect(seen[0]).not.toMatch(/Samwise|Robin/);
    expect(seen[0]).not.toContain(sam.id);
  });

  it("sends the kitchen only when cooking with what they have", async () => {
    const seen: string[] = [];
    setAi(fakeAi(async (text) => (seen.push(text), asks)));
    await turn({ start: "have", have: ["half a cabbage"] });
    await turn({ start: "craving", have: ["half a cabbage"] });
    expect(seen[0]).toContain("half a cabbage");
    expect(seen[1]).not.toContain("half a cabbage");
  });

  it("gives ideas with who they clash with, and what's missing", async () => {
    setAi(fakeAi(async () => guesses));
    const { body } = await turn({ start: "have", have: ["bacon", "pasta"], asked: 2 });
    expect(body.closeness).toBe(100);
    expect(body.question).toBeNull();
    expect(body.ideas.map((i) => i.title)).toEqual(["Bacon pasta", "Tomato rice", "Garlic soup"]);
    expect(body.ideas[0]).toMatchObject({ missing: ["cream"], conflicts: [{ name: "Samwise", label: "pork" }] });
    expect(body.ideas[1]!.conflicts).toEqual([]);
  });

  it("has to guess after enough questions, or when told to, and never repeats a dish that wasn't it", async () => {
    const seen: string[] = [];
    setAi(fakeAi(async (text) => (seen.push(text), { ...guesses, question: "One more?" })));
    expect((await turn({ start: "surprise", asked: 3 })).body.ideas).toHaveLength(3);
    const again = (await turn({ start: "craving", asked: 0, guessNow: true, passed: ["bacon pasta"] })).body;
    expect(again.ideas.map((i) => i.title)).toEqual(["Tomato rice", "Garlic soup"]);
    expect(seen.every((t) => t.includes("Guess now"))).toBe(true);
  });

  it("writes the recipe in the house format, marked as made with AI, and saves nothing", async () => {
    setAi(fakeAi(async () => recipe));
    const res = await robin.request("/api/recipe-builder/recipe", { method: "POST", body: { start: "craving", turns: [], idea: { title: "Bacon pasta" } } });
    const built = (await res.json()) as BuiltRecipe;
    expect(built).toMatchObject({ title: "Bacon pasta", prepSteps: ["Dice the bacon."], tags: ["pasta", "made with ai"], conflicts: [{ name: "Samwise" }] });
    expect(await (await robin.request("/api/recipes")).json()).toEqual([]);

    // What the app sends to save it goes through the normal way in.
    const { conflicts: _, ...draft } = built;
    const saved = await robin.request("/api/recipes", { method: "POST", body: { ...draft, householdId, visibility: "household" } });
    expect(saved.status).toBe(201);
  });

  it("changes the recipe it wrote", async () => {
    const seen: string[] = [];
    setAi(fakeAi(async (text) => (seen.push(text), recipe)));
    await robin.request("/api/recipe-builder/recipe", { method: "POST", body: { start: "craving", idea: { title: "Bacon pasta" }, current: recipe, change: "no oven" } });
    expect(seen[0]).toContain("200 g bacon");
    expect(seen[0]).toContain("<change>\nno oven");
  });

  it("holds no transaction while the AI thinks", async () => {
    let open = -1;
    setAi(fakeAi(async () => {
      const [row] = await sql<{ n: number }[]>`select count(*)::int as n from pg_stat_activity where datname = current_database() and state like 'idle in transaction%'`;
      open = row!.n;
      return asks;
    }));
    await turn({ start: "craving" });
    expect(open).toBe(0);
  });

  it("says so when AI is off, fails, or has nothing to say", async () => {
    expect(await turn({ start: "craving" })).toMatchObject({ status: 422, body: { code: "ai_off" } });
    setAi(fakeAi(async () => Promise.reject(new AiUnavailable("down"))));
    expect((await turn({ start: "craving" })).status).toBe(502);
    setAi(fakeAi(async () => ({ ...asks, question: "" })));
    expect((await turn({ start: "craving" })).status).toBe(502);
    expect((await turn({ start: "nope" })).status).toBe(400);
  });
});

describe("needsForAi", () => {
  it("lists each need once, as a must if it is for anyone", () => {
    const needs = (strict: boolean) => ({ groups: [{ key: "no_pork", strict }], ingredients: [] });
    expect(needsForAi([needs(false), needs(true)])).toEqual(["No pork"]);
  });
});
