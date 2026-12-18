import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { DEFAULT_PLAN_CYCLE } from "@homefarer/shared";

import { setAi } from "../src/ai/current";
import { clearNuggetCache } from "../src/diet-nuggets";
import { fakeAi, household, signUp, type TestUser } from "./helpers";

let owner: TestUser, adult: TestUser, kid: TestUser, neighbour: TestUser, loner: TestUser;
let home: string;

beforeAll(async () => {
  [owner, adult, kid, neighbour, loner] = await Promise.all([signUp("owner"), signUp("adult"), signUp("kid"), signUp("neighbour"), signUp("loner")]);
  home = await household([[owner, "owner"], [adult, "adult"], [kid, "child"]]);
  await household([[neighbour, "owner"]]);
});
afterEach(() => {
  setAi(null);
  clearNuggetCache();
});

interface Me { households: { id: string; aiEnabled: boolean; mealTimes: { days: number[]; slots: string[] } }[] }
const me = async (u: TestUser) => (await (await u.request("/api/me")).json()) as Me;
const put = (u: TestUser, body: unknown, id = home) => u.request(`/api/household/${id}/settings`, { method: "PUT", body });

describe("which meals a household plans", () => {
  it("is everything until the owner changes it, and only the owner can", async () => {
    expect((await me(kid)).households[0]!.mealTimes).toEqual({ days: [1, 2, 3, 4, 5, 6, 7], slots: ["breakfast", "lunch", "dinner"] });

    const workdayDinners = { days: [1, 2, 3, 4, 5], slots: ["dinner"] };
    expect((await put(kid, { mealTimes: workdayDinners })).status).toBe(403);
    expect((await put(adult, { mealTimes: workdayDinners })).status).toBe(403);
    expect((await put(neighbour, { mealTimes: workdayDinners })).status).toBe(404);
    expect((await put(owner, { mealTimes: { days: [], slots: ["dinner"] } })).status).toBe(400);
    expect((await put(owner, { mealTimes: { days: [1], slots: [] } })).status).toBe(400);
    expect((await put(owner, {})).status).toBe(400);

    // Out of order and with repeats, it's tidied.
    const res = await put(owner, { mealTimes: { days: [5, 4, 3, 2, 1, 1], slots: ["dinner"] } });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ aiEnabled: true, aiRecipes: true, recipeLanguage: null, mealTimes: workdayDinners, mealChores: { cook: true, cleanUp: false }, planCycle: DEFAULT_PLAN_CYCLE,
    });

    // Everyone in the household sees it; other households keep everything.
    expect((await me(kid)).households[0]!.mealTimes).toEqual(workdayDinners);
    expect((await me(neighbour)).households[0]!.mealTimes.slots).toHaveLength(3);
  });

  it("keeps the AI setting when the meals change, and the meals when AI changes", async () => {
    await put(owner, { mealTimes: { days: [6, 7], slots: ["breakfast", "lunch"] } });
    await put(owner, { aiEnabled: false });
    expect((await me(adult)).households[0]).toMatchObject({ aiEnabled: false, mealTimes: { days: [6, 7], slots: ["breakfast", "lunch"] } });
    await put(owner, { aiEnabled: true, mealTimes: { days: [1, 2, 3, 4, 5], slots: ["dinner"] } });
    expect((await me(adult)).households[0]).toMatchObject({ aiEnabled: true, mealTimes: { days: [1, 2, 3, 4, 5], slots: ["dinner"] } });
  });

  it("doesn't point out gaps in meals the household doesn't plan", async () => {
    await put(owner, { mealTimes: { days: [1, 2, 3, 4, 5], slots: ["dinner"] } });
    // 2027-03-01 is a Monday.
    await owner.request("/api/meal-plan", { method: "POST", body: { day: "2027-03-01", slot: "dinner", title: "Soup", servings: 2, shared: true } });
    await owner.request("/api/meal-plan", { method: "POST", body: { day: "2027-03-02", slot: "dinner", title: "Pasta", servings: 2, shared: true } });

    const facts = (await (await kid.request("/api/meal-plan/nuggets?from=2027-03-01")).json()) as { nuggets: { text: string }[] };
    expect(facts.nuggets.map((n) => n.text).join(" ")).not.toMatch(/breakfast/i);

    const sent: string[] = [];
    setAi(fakeAi(async (text) => (sent.push(text), { nuggets: [{ emoji: "🍝", text: "Pasta on Tuesday." }] })));
    await kid.request("/api/meal-plan/nuggets?from=2027-03-01");
    expect(sent).toHaveLength(1);
    expect(sent[0]).not.toContain("breakfast");
    expect(sent[0]).not.toContain("lunch");
    expect(sent[0]).toContain("Wednesday 3 March:\n  - dinner: nothing planned");
    expect(sent[0]).toContain("Saturday 6 March:\n  (the family doesn't plan meals on this day)");
  });

  it("is everything for someone without a household", async () => {
    expect((await me(loner)).households).toEqual([]);
  });
});
