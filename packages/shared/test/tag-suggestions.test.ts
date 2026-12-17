import { describe, expect, it } from "vitest";
import { normalizeTag, suggestTags } from "../src/tag-suggestions";

describe("suggestTags", () => {
  it("spots a vegan curry and its cuisine", () => {
    const tags = suggestTags({
      title: "Chickpea and spinach curry",
      ingredients: ["chickpeas", "spinach", "coconut milk", "onion", "garam masala"],
      steps: ["Fry the onion.", "Add everything and simmer."],
      prepMinutes: 10,
      cookMinutes: 15,
    });
    expect(tags).toEqual(["vegan", "vegetarian", "curry", "indian", "quick"]);
  });

  it("calls a recipe with cheese and eggs vegetarian but not vegan", () => {
    const tags = suggestTags({
      title: "Spinach frittata",
      ingredients: ["eggs", "spinach", "feta", "butter"],
      steps: ["Whisk the eggs."],
    });
    expect(tags).toContain("vegetarian");
    expect(tags).not.toContain("vegan");
    expect(tags).toContain("breakfast");
  });

  it("doesn't mistake plant foods for animal ones", () => {
    const tags = suggestTags({
      title: "Roast squash",
      ingredients: ["butternut squash", "eggplant", "peanut butter", "vegetable stock", "butter beans"],
      steps: [],
    });
    expect(tags.slice(0, 2)).toEqual(["vegan", "vegetarian"]);
  });

  it("leaves out diet tags when there's meat or fish, and names the meat", () => {
    const chicken = suggestTags({
      title: "Lemon traybake",
      ingredients: ["chicken thighs", "lemons", "potatoes"],
      steps: ["Roast for 40 minutes."],
      prepMinutes: 10,
      cookMinutes: 40,
    });
    expect(chicken).toEqual(["chicken", "one pot"]);
    const padThai = suggestTags({ title: "Pad thai", ingredients: ["rice noodles", "tofu", "fish sauce"], steps: [] });
    expect(padThai).not.toContain("vegetarian");
    expect(padThai).toEqual(expect.arrayContaining(["noodles", "thai"]));
  });

  it("needs a few ingredients before judging the diet", () => {
    expect(suggestTags({ title: "Toast", ingredients: ["bread"], steps: [] })).not.toContain("vegan");
  });

  it("skips tags the recipe already has, whatever their case", () => {
    const tags = suggestTags(
      { title: "Spaghetti carbonara", ingredients: ["spaghetti", "pancetta", "eggs", "parmesan"], steps: [] },
      ["Pasta"],
    );
    expect(tags).toEqual(["italian"]);
  });

  it("reads the method from the steps", () => {
    const tags = suggestTags({
      title: "Pulled pork",
      ingredients: ["pork shoulder", "bbq sauce", "onion"],
      steps: ["Put everything in the slow cooker on low for 8 hours."],
    });
    expect(tags).toEqual(["pork", "slow cooker"]);
  });

  it("matches whole words only", () => {
    const tags = suggestTags({ title: "Hamburger buns", ingredients: ["flour", "yeast", "water"], steps: [] });
    expect(tags).not.toContain("pork");
  });
});

describe("normalizeTag", () => {
  it("trims, lowercases and squashes spaces", () => {
    expect(normalizeTag("  Middle   Eastern ")).toBe("middle eastern");
  });
});
