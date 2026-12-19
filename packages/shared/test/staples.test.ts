import { describe, expect, it } from "vitest";
import { RECIPE_LANGUAGES } from "../src/recipe-language";
import {
  answerStaplesSchema, BASE_STAPLES, baseStaples, categoryKey, categoryOf, sameIngredient, stapleIndexes, staplesIn,
  translateBaseStaples, unansweredNames, weekStaples,
} from "../src/staples";

const staple = (name: string) => ({ key: categoryKey(name), name, category: "staple" as const });
const ignored = (name: string) => ({ key: categoryKey(name), name, category: "not_staple" as const });

describe("categoryKey", () => {
  it.each([
    ["Garlic", "garlic"],
    ["cloves garlic", "garlic"],
    ["garlic cloves, minced", "garlic"],
    ["Tomatoes", "tomato"],
    ["large onions", "onion"],
    ["freshly grated parmesan", "parmesan"],
    ["Olive oil", "olive oil"],
  ])("reads %s as %s", (name, key) => expect(categoryKey(name)).toBe(key));

  it("keeps words that change what a thing is", () => {
    expect(categoryKey("coconut milk")).not.toBe(categoryKey("milk"));
    expect(categoryKey("olive oil")).not.toBe(categoryKey("oil"));
  });
});

describe("stapleIndexes", () => {
  it("finds a recipe's staples by their own names", () => {
    const entries = [staple("Salt"), staple("Olive oil"), staple("Garlic"), ignored("Spaghetti")];
    const ings = [{ name: "spaghetti" }, { name: "olive oil" }, { name: "garlic cloves" }, { name: "sea salt" }, { name: "salt" }];
    expect(stapleIndexes(entries, ings)).toEqual([1, 2, 4]);
    expect(categoryOf(entries, "cloves of garlic")?.name).toBe("Garlic");
  });

  it.each([
    ["Pepper", "black pepper"],
    ["Olive oil", "extra virgin olive oil"],
    ["Rice", "basmati rice"],
    ["Olive oil", "olive oli"],
  ])("never lets %s stand in for %s", (name, ing) => {
    expect(stapleIndexes([staple(name)], [{ name: ing }])).toEqual([]);
  });
});

describe("unansweredNames", () => {
  it("lists each new name once, leaving out staples and ignored ones", () => {
    const entries = [staple("Garlic"), ignored("Parsley")];
    expect(unansweredNames(entries, ["garlic cloves", "black pepper", "Parsley", "Black peppers", "  ", "lemon"])).toEqual([
      { key: "black pepper", name: "Black pepper" },
      { key: "lemon", name: "Lemon" },
    ]);
  });
});

describe("staplesIn", () => {
  it("names the staples a recipe uses, once each", () => {
    const entries = [staple("Garlic"), staple("Salt"), ignored("Lemon")];
    expect(staplesIn(entries, ["salt", "lemon", "garlic", "Salt"])).toEqual(["Salt", "Garlic"]);
  });
});

describe("sameIngredient", () => {
  it("reads names as keys", () => {
    expect(sameIngredient("Rice", "rice")).toBe(true);
    expect(sameIngredient("Garlic", "2 garlic cloves".replace(/^\d+ /, ""))).toBe(true);
    expect(sameIngredient("Pepper", "Black pepper")).toBe(false);
  });
});

describe("weekStaples", () => {
  it("lists the staples this week's meals use, once each, with the meals", () => {
    const entries = [staple("Olive oil"), staple("Rice"), staple("Flour"), ignored("Garlic")];
    const week = weekStaples(entries, [
      { title: "Pasta", ingredients: ["spaghetti", "olive oil", "garlic"] },
      { title: "Curry", ingredients: ["rice", "onion", "olive oil"] },
      { title: "Curry", ingredients: ["rice"] },
      { title: "Risotto", ingredients: ["arborio rice", "extra virgin olive oil"] },
    ]);
    expect(week).toEqual([
      { key: "olive oil", name: "Olive oil", meals: ["Pasta", "Curry"] },
      { key: "rice", name: "Rice", meals: ["Curry"] },
    ]);
  });
});

describe("base staples", () => {
  it("has the same items in every recipe language, each its own name", () => {
    for (const { code } of RECIPE_LANGUAGES) {
      expect(BASE_STAPLES[code]).toHaveLength(BASE_STAPLES.en.length);
      expect(new Set(BASE_STAPLES[code].map(categoryKey)).size).toBe(BASE_STAPLES.en.length);
    }
  });

  it("are English when recipes stay as they came", () => {
    expect(baseStaples(null)).toBe(BASE_STAPLES.en);
    expect(baseStaples("de")).toContain("Knoblauch");
  });

  it("swap languages for the ones still kept, leaving the household's own alone", () => {
    const keys = ["salt", "garlic", "cumin"];
    expect(translateBaseStaples(keys, null, "de")).toEqual([["salt", "Salz"], ["garlic", "Knoblauch"]]);
    expect(translateBaseStaples(keys, "en", "en")).toEqual([]);
    // Same word in both: nothing to swap.
    expect(translateBaseStaples(["salt"], "en", "sv")).toEqual([]);
  });
});

describe("answerStaplesSchema", () => {
  it("needs at least one answer", () => {
    expect(answerStaplesSchema.safeParse({}).success).toBe(false);
    expect(answerStaplesSchema.parse({ staple: ["Salt"] })).toEqual({ staple: ["Salt"], notStaple: [] });
  });
});
