import { describe, expect, it } from "vitest";

import { factNuggets, isEverydayIngredient, nuggetDigest, type NuggetMeal } from "../src/diet-nuggets";

const meal = (day: string, title: string, ingredients: string[], tags: string[] = [], slot: NuggetMeal["slot"] = "dinner"): NuggetMeal => ({
  day, slot, title, tags, ingredients,
});

const week: NuggetMeal[] = [
  meal("2026-12-17", "Potato gratin", ["potatoes", "cream", "garlic", "salt"], ["comfort"]),
  meal("2026-12-18", "Roast chicken", ["chicken", "potatoes", "carrots", "olive oil"], ["comfort"]),
  meal("2026-12-19", "Fish pie", ["cod", "potatoes", "peas", "milk"]),
  meal("2026-12-20", "Pizza night", []),
];

describe("diet nuggets from the rules", () => {
  it("finds the favourite ingredient, past the staples", () => {
    expect(factNuggets(week, 0)).toHaveLength(3);
    const texts = [0, 1, 2, 3, 4, 5, 6, 7].flatMap((s) => factNuggets(week, s).map((n) => n.text));
    expect(texts).toContain("3 meals with potatoes in them. Someone's a fan!");
    expect(texts.some((t) => t.startsWith("Salt"))).toBe(false);
    expect(texts).toContain("Fish is on the menu once.");
    expect(texts).toContain("1 meal is meat-free in the next 7 days.");
    expect(texts).toContain("2 meals are tagged “comfort”. A theme is emerging!");
  });

  const all = (meals: NuggetMeal[]) => Array.from({ length: 40 }, (_, s) => factNuggets(meals, s).map((n) => n.text)).flat();

  it("never remarks on what nearly every recipe has", () => {
    const base = ["garlic cloves, minced", "Red onion", "Extra virgin olive oil", "black pepper", "fresh parsley"];
    const texts = all(["2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20"].map((d, i) => meal(d, `Dish ${i}`, [...base, "rice"], ["dinner"])));
    expect(texts).toContain("4 meals with rice in them. Someone's a fan!");
    expect(texts.join(" ")).not.toMatch(/garlic|onion|olive|parsley|tagged/i);
    // Five things from the veg aisle, but nothing colourful.
    expect(texts.join(" ")).not.toMatch(/colourful/);
    expect(texts).toContain("Not much fruit and veg so far. Room for a crunchy side?");
  });

  it("doesn't call an ingredient in two meals a favourite", () => {
    expect(all(week.slice(0, 2)).join(" ")).not.toContain("Someone's a fan");
  });

  it("knows everyday ingredients from telling ones", () => {
    for (const i of ["Garlic cloves", "garlic powder", "brown onions", "sea salt", "vegetable stock", "smoked paprika", "bay leaves", "ground cumin"]) {
      expect(isEverydayIngredient(i), i).toBe(true);
    }
    for (const i of ["red pepper", "sweet potatoes", "peanut butter", "butter beans", "coconut milk", "chicken", "fennel"]) {
      expect(isEverydayIngredient(i), i).toBe(false);
    }
  });

  it("always gives three when the plan has anything, the same three for the same seed", () => {
    expect(factNuggets([meal("2026-12-17", "Toast", [])])).toHaveLength(3);
    expect(factNuggets(week, 42)).toEqual(factNuggets(week, 42));
    expect(factNuggets([])).toEqual([]);
  });

  it("asks where the fibre is, gently, when there's none", () => {
    const texts = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].flatMap((s) => factNuggets(week, s).map((n) => n.text));
    expect(texts.some((t) => t.includes("fibre") || t.includes("Fibre"))).toBe(true);
  });

  it("gives the same digest whatever the order", () => {
    expect(nuggetDigest(week)).toBe(nuggetDigest([...week].reverse()));
    expect(nuggetDigest(week)).not.toBe(nuggetDigest(week.slice(1)));
  });
});
