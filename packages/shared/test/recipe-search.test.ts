import { describe, expect, it } from "vitest";
import { matchReasonLabel, searchRecipes, type SearchableRecipe } from "../src/recipe-search";

const salad: SearchableRecipe = {
  title: "Greek salad",
  tags: ["vegetarian", "quick"],
  description: "Crunchy and fresh, best in summer.",
  ingredients: ["Tomatoes", "cucumber", "feta", "extra virgin olive oil", "Kalamata olives"],
};
const stew: SearchableRecipe = {
  title: "Beef stew",
  tags: ["winter"],
  description: "Slow and rich. Drizzle with olive oil before serving.",
  ingredients: ["beef", "carrots", "1 onion"],
};
const tart: SearchableRecipe = { title: "Olive oil cake", tags: ["baking"], ingredients: ["flour", "olive oil", "sugar"] };
const brulee: SearchableRecipe = { title: "Crème brûlée", tags: ["dessert"], ingredients: ["crème fraîche", "egg yolks"] };
const all = [salad, stew, tart, brulee];

/** The reason line for the first result. */
const why = (query: string, recipes = all) => matchReasonLabel(searchRecipes(recipes, query)[0]?.reasons ?? []);

const titles = (query: string) => searchRecipes(all, query).map((m) => m.recipe.title);

describe("searchRecipes", () => {
  it("finds recipes by ingredient, not just title", () => {
    expect(titles("olive oil")).toEqual(["Olive oil cake", "Greek salad", "Beef stew"]);
    expect(titles("cucumber")).toEqual(["Greek salad"]);
  });

  it("says why each recipe matched", () => {
    const [cake, salad, stew] = searchRecipes(all, "olive oil");
    expect(cake?.reasons).toEqual([{ kind: "title" }, { kind: "ingredient", names: ["olive oil"] }]);
    expect(matchReasonLabel(salad?.reasons ?? [])).toBe("contains extra virgin olive oil");
    expect(matchReasonLabel(stew?.reasons ?? [])).toBe("mentioned in the description");
  });

  it("finds tags and descriptions", () => {
    expect(titles("vegetarian")).toEqual(["Greek salad"]);
    expect(why("vegetarian")).toBe("tagged vegetarian");
    expect(titles("summer")).toEqual(["Greek salad"]);
  });

  it("matches plurals, accents and the start of words", () => {
    expect(titles("tomato")).toEqual(["Greek salad"]);
    expect(titles("carrot")).toEqual(["Beef stew"]);
    expect(titles("onions")).toEqual(["Beef stew"]);
    expect(titles("creme fraiche")).toEqual(["Crème brûlée"]);
    expect(titles("cucu")).toEqual(["Greek salad"]);
    // Only the start of a word counts: "oil" is not found inside "boil".
    expect(titles("oil")).toEqual(["Olive oil cake", "Greek salad", "Beef stew"]);
  });

  it("needs every word somewhere, across fields", () => {
    expect(titles("quick feta")).toEqual(["Greek salad"]);
    expect(why("quick feta")).toBe("contains feta · tagged quick");
    expect(titles("quick beef")).toEqual([]);
  });

  it("lists a few matching ingredients and counts the rest", () => {
    const r = { title: "Many", tags: [], ingredients: ["red onion", "white onion", "spring onions", "Red onion"] };
    expect(why("onion", [r])).toBe("contains red onion, white onion and 1 more");
  });

  it("returns everything, without reasons, for an empty search", () => {
    expect(searchRecipes(all, "  ").map((m) => m.reasons)).toEqual([[], [], [], []]);
  });
});
