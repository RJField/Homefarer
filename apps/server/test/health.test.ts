import { applyPreset, NO_DIET_GOALS, parseIngredientLine, type DietGoals, type HealthTrend, type HealthWeek } from "@homefarer/shared";
import { beforeAll, describe, expect, it } from "vitest";

import { household, signUp, type TestUser } from "./helpers";

async function json<T>(res: Promise<Response>): Promise<T> {
  return (await (await res).json()) as T;
}

let robin: TestUser, sam: TestUser, outsider: TestUser;
let home: string;
const MON = "2027-03-01";
const meals: Record<string, string> = {};

async function recipe(user: TestUser, title: string, ingredients: string[], visibility: "private" | "household" = "household") {
  return json<{ id: string }>(
    user.request("/api/recipes", {
      method: "POST",
      body: { title, servings: 4, ingredients: ingredients.map((line) => { const p = parseIngredientLine(line); return { quantity: p.quantity, unit: p.unit, name: p.name }; }), steps: ["Cook."], householdId: home, visibility },
    }),
  );
}

async function plan(user: TestUser, day: string, body: object, shared = true) {
  const res = await user.request("/api/meal-plan", { method: "POST", body: { day, slot: "dinner", servings: 4, shared, ...body } });
  if (!res.ok) throw new Error(await res.text());
  return ((await res.json()) as { id: string }).id;
}

const balanced = (change: Partial<DietGoals> = {}): DietGoals => ({ ...applyPreset(NO_DIET_GOALS, "balanced"), ...change });

beforeAll(async () => {
  [robin, sam, outsider] = await Promise.all([signUp("Robin"), signUp("Sam"), signUp("Eve")]);
  home = await household([[robin, "owner"], [sam, "adult"]]);
  await household([[outsider, "owner"]]);
  const chilli = await recipe(robin, "Chilli", ["500 g beef mince", "1 onion", "1 can kidney beans", "400 g chopped tomatoes"]);
  const dal = await recipe(robin, "Dal", ["dried lentils", "onion", "carrots", "spinach"]);
  meals.chilli = await plan(robin, "2027-03-01", { recipeId: chilli.id });
  meals.dal = await plan(robin, "2027-03-02", { recipeId: dal.id });
  meals.burgers = await plan(robin, "2027-03-03", { title: "Burgers and chips" });
  meals.chilli2 = await plan(robin, "2027-03-04", { recipeId: chilli.id });
  // Robin's own lunch: Sam doesn't eat it.
  meals.private = await plan(robin, "2027-03-05", { recipeId: chilli.id, slot: "lunch" }, false);
});

describe("diet goals", () => {
  it("start empty", async () => {
    const got = await json<{ goals: DietGoals; hasGoals: boolean }>(sam.request("/api/health/goals"));
    expect(got).toEqual({ goals: NO_DIET_GOALS, hasGoals: false });
  });

  it("save, and refuse nonsense", async () => {
    expect((await robin.request("/api/health/goals", { method: "PUT", body: balanced() })).status).toBe(200);
    expect((await json<{ hasGoals: boolean }>(robin.request("/api/health/goals"))).hasGoals).toBe(true);
    const bad = await robin.request("/api/health/goals", { method: "PUT", body: { ...balanced(), daily: { ...balanced().daily, kcal: 99999 } } });
    expect(bad.status).toBe(400);
  });

  it("stay private until shared", async () => {
    await sam.request("/api/health/goals", { method: "PUT", body: balanced({ preset: "heart" }) });
    let week = await json<HealthWeek>(robin.request(`/api/health/week?from=${MON}`));
    expect(week.family).toEqual([]);

    await sam.request("/api/health/goals", { method: "PUT", body: balanced({ share: "household" }) });
    week = await json<HealthWeek>(robin.request(`/api/health/week?from=${MON}`));
    expect(week.family.map((f) => f.name)).toEqual(["Sam"]);

    // Someone outside the household never sees them.
    const eve = await json<HealthWeek>(outsider.request(`/api/health/week?from=${MON}`));
    expect(eve.family).toEqual([]);
  });

  it("can be forgotten", async () => {
    await outsider.request("/api/health/goals", { method: "PUT", body: balanced() });
    const res = await json<{ hasGoals: boolean }>(outsider.request("/api/health/goals", { method: "DELETE" }));
    expect(res.hasGoals).toBe(false);
  });
});

describe("the week", () => {
  it("counts the meals each person eats", async () => {
    const r = await json<HealthWeek>(robin.request(`/api/health/week?from=${MON}`));
    const s = await json<HealthWeek>(sam.request(`/api/health/week?from=${MON}`));
    expect(r.week.coverage.meals).toBe(5);
    expect(s.week.coverage.meals).toBe(4);
    expect(r.week.limits.find((l) => l.key === "red-meat")!.used).toBe(4);
    expect(r.week.days[1]!.meatFree).toBe(true);
    expect(r.week.plants.points).toBeGreaterThan(4);
    // Read from the title alone.
    expect(r.week.limits.find((l) => l.key === "red-meat")!.meals).toContain("Burgers and chips");
  });

  it("lets a treat off the limits, and keeps marks private", async () => {
    const res = await robin.request(`/api/health/marks/${meals.burgers}`, { method: "PUT", body: { mark: "treat" } });
    expect(res.status).toBe(200);
    await robin.request(`/api/health/marks/${meals.chilli2}`, { method: "PUT", body: { mark: "skipped" } });
    const r = await json<HealthWeek>(robin.request(`/api/health/week?from=${MON}`));
    const red = r.week.limits.find((l) => l.key === "red-meat")!;
    expect(red).toMatchObject({ used: 2, excused: 1 });
    expect(r.week.treats.used).toBe(1);
    expect(r.week.coverage.skipped).toBe(1);
    const s = await json<HealthWeek>(sam.request(`/api/health/week?from=${MON}`));
    expect(s.week.treats.used).toBe(0);
    expect(s.week.coverage.skipped).toBe(0);
    // And clears.
    await robin.request(`/api/health/marks/${meals.chilli2}`, { method: "PUT", body: { mark: null } });
    expect((await json<HealthWeek>(robin.request(`/api/health/week?from=${MON}`))).week.coverage.skipped).toBe(0);
  });

  it("won't mark a meal you can't see", async () => {
    const res = await sam.request(`/api/health/marks/${meals.private}`, { method: "PUT", body: { mark: "treat" } });
    expect(res.status).toBe(404);
    const eve = await outsider.request(`/api/health/marks/${meals.chilli}`, { method: "PUT", body: { mark: "treat" } });
    expect(eve.status).toBe(404);
  });

  it("gives a trend of recent weeks", async () => {
    const t = await json<HealthTrend>(robin.request(`/api/health/trend?to=2027-03-03&weeks=4`));
    expect(t.weeks.map((w) => w.from)).toEqual(["2027-02-08", "2027-02-15", "2027-02-22", "2027-03-01"]);
    expect(t.weeks[3]!.meals).toBe(5);
    expect(t.streak).toBe(1);
  });

  it("needs a date", async () => {
    expect((await robin.request("/api/health/week")).status).toBe(400);
  });
});
