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
  // Outside the 7 days, after and before.
  await plan("2027-03-08", pie);
  await plan("2027-02-28", null, "Sunday roast");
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
    // Only the 7 days from today, each with its weekday written out.
    expect(sent[0]).toContain("Today is Monday 1 March. The notes are about Monday 1 March to Sunday 7 March.");
    expect(sent[0]).toContain("Monday 1 March (today):\n  - breakfast: nothing planned");
    expect(sent[0]).toContain("Tuesday 2 March (tomorrow):");
    expect(sent[0]).toContain("  - dinner: Pizza night (no recipe)");
    expect(sent[0]).not.toContain("8 March");
    expect(sent[0]).not.toContain("Sunday roast");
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

  it("drops notes that put a meal on the wrong day or invent who cooks", async () => {
    setAi(fakeAi(async () => ({
      nuggets: [
        { emoji: "🐟", text: "Fish pie on Monday, lovely!" },
        { emoji: "🥞", text: "Pancakes made by the kids? Sounds tasty." },
        { emoji: "🍕", text: "Pizza night on Thursday. The weekend starts early!" },
        { emoji: "🥔", text: "Potato gratin today and fish pie tomorrow." },
        { emoji: "🌮", text: "Tacos on Saturday!" },
      ],
    })));
    const { body } = await nuggets(alice);
    expect(body.source).toBe("ai");
    expect(body.nuggets.map((n) => n.text).slice(0, 2)).toEqual([
      "Pizza night on Thursday. The weekend starts early!",
      "Potato gratin today and fish pie tomorrow.",
    ]);
    expect(body.nuggets).toHaveLength(3);
  });

  it("drops notes about what nearly every recipe has, unless it's the name of a meal", async () => {
    await eve.request("/api/meal-plan", { method: "POST", body: { day: "2027-03-05", slot: "dinner", title: "Garlic prawns", servings: 2 } });
    setAi(fakeAi(async () => ({
      nuggets: [
        { emoji: "🧄", text: "Garlic pops up in 6 of the meals with recipes. Your kitchen is going to smell wonderful." },
        { emoji: "🍤", text: "Garlic prawns on Friday, fancy!" },
      ],
    })));
    const { body } = await nuggets(eve);
    expect(body.source).toBe("ai");
    expect(body.nuggets[0]!.text).toBe("Garlic prawns on Friday, fancy!");
    expect(body.nuggets.map((n) => n.text).join(" ")).not.toContain("pops up");
  });

  it("dates a weekday that falls next week, so it isn't read as this week's", async () => {
    const sent: string[] = [];
    setAi(fakeAi(async (text) => {
      sent.push(text);
      return {
        nuggets: [
          { emoji: "🐟", text: "Fish pie on Monday sneaks in some peas." },
          { emoji: "🍕", text: "Pizza night today!" },
          { emoji: "🥧", text: "Fish pie on Mon 8 again." },
        ],
      };
    }));
    // From Thursday: Monday 1 March has gone, and Monday 8 March is in the 7 days.
    const { body } = await nuggets(alice, "from=2027-03-04");
    expect(sent[0]).toContain("Thursday 4 March (today):");
    expect(sent[0]).toContain("Sunday 7 March:");
    expect(sent[0]).toContain("Monday 8 March (next week):");
    expect(sent[0]).not.toContain("Potato gratin");
    expect(body.meals).toBe(3);
    expect(body.nuggets.map((n) => n.text)).toEqual([
      "Fish pie on Monday 8 sneaks in some peas.",
      "Pizza night today!",
      "Fish pie on Mon 8 again.",
    ]);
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
    expect((await nuggets(eve, "from=2028-03-01")).body).toMatchObject({ meals: 0, nuggets: [] });
    expect((await nuggets(alice, "from=soon")).status).toBe(400);
  });
});
