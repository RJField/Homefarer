import { describe, expect, it } from "vitest";
import { categoryKey, categoryOf, stapleIndexes, weekStaples } from "../src/staples";

const staple = (name: string) => ({ key: categoryKey(name), name, category: "staple" as const });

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
  it("finds a recipe's staples, however the recipe writes them", () => {
    const entries = [staple("Salt"), staple("Olive oil"), staple("Garlic")];
    const ings = [{ name: "spaghetti" }, { name: "olive oil" }, { name: "garlic cloves" }, { name: "sea salt" }, { name: "salt" }];
    expect(stapleIndexes(entries, ings)).toEqual([1, 2, 4]);
    expect(categoryOf(entries, "cloves of garlic")?.name).toBe("Garlic");
  });
});

describe("weekStaples", () => {
  it("lists the staples this week's meals use, once each, with the meals", () => {
    const entries = [staple("Olive oil"), staple("Rice"), staple("Flour")];
    const week = weekStaples(entries, [
      { title: "Pasta", ingredients: ["spaghetti", "olive oil", "garlic"] },
      { title: "Curry", ingredients: ["rice", "onion", "olive oil"] },
      { title: "Curry", ingredients: ["rice"] },
    ]);
    expect(week).toEqual([
      { key: "olive oil", name: "Olive oil", meals: ["Pasta", "Curry"] },
      { key: "rice", name: "Rice", meals: ["Curry"] },
    ]);
  });
});
