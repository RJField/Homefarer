import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { setAi } from "../src/ai/current";
import { AiUnavailable } from "../src/ai/provider";
import { clearNuggetCache } from "../src/diet-nuggets";
import { fakeAi, household, signUp, type TestUser } from "./helpers";

let alice: TestUser, bob: TestUser, eve: TestUser;
const from = "2027-03-01";

beforeAll(async () => {
  [alice, bob, eve] = await Promise.all([signUp("alice"), signUp("bob"), signUp("eve")]);
  await household([[alice, "owner"], [bob, "adult"]]);
  const me = (await (await alice.request("/api/me")).json()) as { households: { id: string }[] };
  const householdId = me.households[0]!.id;
  const recipe = async (title: string, ingredients: string[], tags: string[], visibility: "household" | "private" = "household") =>
    ((await (
      await alice.request("/api/recipes", {
        method: "POST",
        body: { title, servings: 2, tags, ingredients: ingredients.map((name) => ({ name })), steps: ["Cook."], householdId, visibility },
      })
    ).json()) as { id: string }).id;
  const gratin = await recipe("Potato gratin", ["potatoes", "cream", "garlic"], ["comfort"]);
  const pie = await recipe("Fish pie", ["cod", "potatoes", "peas"], ["comfort"]);
  const secret = await recipe("Secret stew", ["saffron", "potatoes"], ["secret-tag"], "private");
  const plan = (day: string, recipeId: string | null, title?: string) =>
    alice.request("/api/meal-plan", { method: "POST", body: { day, slot: "dinner", recipeId, title, servings: 2, shared: true } });
  await plan("2027-03-01", gratin);
  await plan("2027-03-02", pie);
  await plan("2027-03-03", secret);
  await plan("2027-03-04", null, "Pizza night");
  // Outside the 7 days.
  await plan("2027-03-08", pie);
});

afterEach(() => {
  setAi(null);
  clearNuggetCache();
});

interface Result { from: string; to: string; source: string; meals: number; nuggets: { emoji: string; text: string }[] }
async function nuggets(user: TestUser, query = `from=${from}`) {
  const res = await user.request(`/api/meal-plan/nuggets?${query}`);
  return { status: res.status, body: (await res.json()) as Result };
}

describe("diet nuggets on Home", () => {
  it("gives facts from the rules when AI is off", async () => {
    const { status, body } = await nuggets(alice);
    expect(status).toBe(200);
    expect(body).toMatchObject({ from, to: "2027-03-07", source: "facts", meals: 4 });
    expect(body.nuggets).toHaveLength(3);
  });

  it("asks the AI once per plan, with meal data only, and only recipes the person can open", async () => {
    const sent: string[] = [];
    setAi(fakeAi(async (text) => {
      sent.push(text);
      return { nuggets: [{ emoji: "🥔", text: "Oh, you all love your potatoes!" }, { emoji: "🫘", text: "Where is your fibre?" }, { emoji: "🐟", text: "Fish pie on Tuesday." }] };
    }));
    const first = await nuggets(bob);
    expect(first.body.source).toBe("ai");
    expect(first.body.nuggets.map((n) => n.text)).toEqual(["Oh, you all love your potatoes!", "Where is your fibre?", "Fish pie on Tuesday."]);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain("ingredients: potatoes, cream, garlic");
    expect(sent[0]).toContain("Pizza night");
    // Alice's private recipe: Bob sees the meal's title on the plan, but not its ingredients or tags.
    expect(sent[0]).not.toContain("saffron");
    expect(sent[0]).not.toContain("secret-tag");
    expect(sent[0]).not.toContain("2027-03-08");
    // Nobody's name or email.
    expect(sent[0]).not.toMatch(/alice|bob|example\.test/i);

    // Loading again, the same plan: from the cache.
    await nuggets(bob);
    expect(sent).toHaveLength(1);

    // A refresh asks again, saying what it already said.
    const fresh = await nuggets(bob, `from=${from}&fresh=1`);
    expect(fresh.body.source).toBe("ai");
    // Right after the last answer, a refresh doesn't call the AI again.
    expect(sent).toHaveLength(1);
    const now = Date.now();
    vi.spyOn(Date, "now").mockReturnValue(now + 20_000);
    await nuggets(bob, `from=${from}&fresh=1`);
    vi.restoreAllMocks();
    expect(sent).toHaveLength(2);
    expect(sent[1]).toContain("<already-said>\n- Oh, you all love your potatoes!");
  });

  it("asks again when the plan changes, and tops up a short answer", async () => {
    const sent: string[] = [];
    setAi(fakeAi(async (text) => {
      sent.push(text);
      return { nuggets: [{ emoji: "not an emoji", text: "  Lots   of comfort food!  " }] };
    }));
    const { body } = await nuggets(alice);
    // Topped up from the rules, emoji tidied.
    expect(body.nuggets[0]).toEqual({ emoji: "✨", text: "Lots of comfort food!" });
    expect(body.nuggets).toHaveLength(3);
    await alice.request("/api/meal-plan", { method: "POST", body: { day: "2027-03-05", slot: "lunch", title: "Soup", servings: 2, shared: true } });
    await nuggets(alice);
    expect(sent).toHaveLength(2);
  });

  it("falls back to the facts when the AI fails, without asking on every load", async () => {
    let asked = 0;
    setAi(fakeAi(async () => {
      asked++;
      throw new AiUnavailable("down");
    }));
    expect((await nuggets(alice)).body.source).toBe("facts");
    expect((await nuggets(alice)).body.source).toBe("facts");
    expect(asked).toBe(1);
  });

  it("has nothing to say about an empty week, and checks its input", async () => {
    expect((await nuggets(eve)).body).toMatchObject({ meals: 0, nuggets: [] });
    expect((await nuggets(alice, "from=soon")).status).toBe(400);
  });
});
