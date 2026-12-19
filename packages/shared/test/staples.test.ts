import { describe, expect, it } from "vitest";
import { categoryKey, categoryOf, matchesStaple, stapleIndexes, weekStaples } from "../src/staples";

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
    expect(stapleIndexes(entries, ings)).toEqual([1, 2, 3, 4]);
    expect(categoryOf(entries, "cloves of garlic")?.name).toBe("Garlic");
  });
});

describe("matchesStaple", () => {
  it.each([
    ["Olive oil", "extra virgin olive oil"],
    ["Olive oil", "Extra-virgin olive oil"],
    ["Extra virgin olive oil", "olive oil"],
    ["Rice", "long grain rice"],
    ["Rice", "long-grain white rice"],
    ["Rice", "basmati rice"],
    ["Salt", "kosher salt"],
    ["Salt", "flaky sea salt"],
    ["Black pepper", "freshly ground black pepper"],
    ["Black pepper", "cracked black pepper"],
    ["Flour", "all-purpose flour"],
    ["Flour", "plain flour"],
    ["Sugar", "granulated sugar"],
    ["Sugar", "caster sugar"],
    ["Butter", "unsalted butter"],
    ["Eggs", "free-range eggs"],
    ["Soy sauce", "low sodium soy sauce"],
    ["Chili flakes", "chilli flakes"],
    ["Olive oil", "olive oli"],
    ["Pepper", "black pepper"],
    ["Pepper", "freshly ground black pepper"],
    ["Pepper", "white pepper"],
    ["Pepper", "black peppercorns"],
    ["Vegetable oil", "vegatable oil"],
  ])("%s covers %s", (staple, ing) => expect(matchesStaple(categoryKey(staple), ing)).toBe(true));

  it.each([
    ["Milk", "coconut milk"],
    ["Sugar", "brown sugar"],
    ["Oil", "olive oil"],
    ["Olive oil", "coconut oil"],
    ["Vinegar", "white wine vinegar"],
    ["Flour", "rice flour"],
    ["Pasta", "paste"],
    ["Pepper", "red pepper"],
    ["Pepper", "bell peppers"],
    ["Pepper", "green pepper"],
    ["Black pepper", "red peppers"],
    ["Rice", "rice vinegar"],
    ["Butter", "peanut butter"],
  ])("%s does not cover %s", (staple, ing) => expect(matchesStaple(categoryKey(staple), ing)).toBe(false));
});

describe("weekStaples", () => {
  it("lists the staples this week's meals use, once each, with the meals", () => {
    const entries = [staple("Olive oil"), staple("Rice"), staple("Flour")];
    const week = weekStaples(entries, [
      { title: "Pasta", ingredients: ["spaghetti", "olive oil", "garlic"] },
      { title: "Curry", ingredients: ["rice", "onion", "olive oil"] },
      { title: "Curry", ingredients: ["rice"] },
      { title: "Risotto", ingredients: ["arborio rice", "extra virgin olive oil"] },
    ]);
    expect(week).toEqual([
      { key: "olive oil", name: "Olive oil", meals: ["Pasta", "Curry", "Risotto"] },
      { key: "rice", name: "Rice", meals: ["Curry"] },
    ]);
  });
});
