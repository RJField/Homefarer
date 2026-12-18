import { describe, expect, it } from "vitest";
import { cookFromPantry, daysLeft, pantryCovers, pantryFit, pantryKey, stockAmount, useByLabel } from "../src/pantry";

const line = (name: string, quantity: number | null = null, unit: string | null = null, inStock = true) => ({ name, quantity, unit, inStock });

describe("pantryKey", () => {
  it.each([
    ["Garlic", "garlic"],
    ["cloves garlic", "garlic"],
    ["garlic cloves, minced", "garlic"],
    ["Tomatoes", "tomato"],
    ["large onions", "onion"],
    ["freshly grated parmesan", "parmesan"],
    ["coconut milk", "coconut milk"],
  ])("reads %s as %s", (name, key) => expect(pantryKey(name)).toBe(key));

  it("keeps words that change what a thing is", () => {
    expect(pantryKey("coconut milk")).not.toBe(pantryKey("milk"));
    expect(pantryKey("olive oil")).not.toBe(pantryKey("oil"));
  });
});

describe("pantryCovers", () => {
  it("counts a line without an amount as enough", () => {
    expect(pantryCovers([line("salt")], { name: "salt", quantity: 1, unit: "tsp" }).cover).toBe("all");
    expect(pantryCovers([line("rice", 500, "g")], { name: "rice", quantity: null, unit: null }).cover).toBe("all");
  });

  it("compares amounts across units", () => {
    expect(pantryCovers([line("rice", 1, "kg")], { name: "rice", quantity: 300, unit: "g" }).cover).toBe("all");
    expect(pantryCovers([line("rice", 200, "g")], { name: "rice", quantity: 300, unit: "g" }).cover).toBe("some");
    expect(pantryCovers([line("eggs", 6)], { name: "egg", quantity: 2, unit: null }).cover).toBe("all");
    expect(pantryCovers([line("eggs", 1)], { name: "egg", quantity: 2, unit: null }).cover).toBe("some");
  });

  it("says some when amounts can't be compared", () => {
    expect(pantryCovers([line("onion", 2)], { name: "onion", quantity: 300, unit: "g" }).cover).toBe("some");
  });

  it("doesn't count a staple that ran out", () => {
    const m = pantryCovers([line("milk", null, null, false)], { name: "milk", quantity: 1, unit: "l" });
    expect(m.cover).toBe("none");
    expect(m.line?.name).toBe("milk");
  });

  it("finds nothing for something else", () => {
    expect(pantryCovers([line("milk")], { name: "coconut milk", quantity: 400, unit: "ml" }).cover).toBe("none");
  });
});

describe("pantryFit", () => {
  it("sorts a recipe's ingredients into have, some and missing", () => {
    const fit = pantryFit([line("salt"), line("butter", 50, "g"), line("flour", 1, "kg")], [
      { name: "flour", quantity: 250, unit: "g" },
      { name: "butter", quantity: 125, unit: "g" },
      { name: "sugar", quantity: 100, unit: "g" },
      { name: "salt", quantity: null, unit: null },
    ]);
    expect(fit).toEqual({ have: [0, 3], some: [1], total: 4 });
  });
});

describe("cookFromPantry", () => {
  const recipes = [
    { title: "Omelette", ingredients: ["eggs", "butter", "chives"] },
    { title: "Pancakes", ingredients: ["flour", "eggs", "milk", "butter"] },
    { title: "Curry", ingredients: ["coconut milk", "curry paste", "spinach", "rice"] },
    { title: "Toast", ingredients: ["bread"] },
  ];

  it("puts recipes that need least from the shop first, and leaves out those with nothing at home", () => {
    const ranked = cookFromPantry(recipes, [line("eggs", 6), line("butter"), line("flour"), line("milk")]);
    expect(ranked.map((r) => r.recipe.title)).toEqual(["Pancakes", "Omelette"]);
    expect(ranked[1]!.missing).toEqual(["chives"]);
  });

  it("puts recipes that use up what goes off soon first", () => {
    const ranked = cookFromPantry(recipes, [line("eggs", 6), line("butter"), line("flour"), line("milk"), line("spinach")], ["spinach"]);
    expect(ranked[0]!.recipe.title).toBe("Curry");
    expect(ranked[0]!.usesSoon).toEqual(["spinach"]);
  });
});

describe("stockAmount", () => {
  it("adds what was bought to what was there", () => {
    expect(stockAmount({ quantity: 500, unit: "g", inStock: true }, { quantity: 1, unit: "kg" })).toEqual({ quantity: 1.5, unit: "kg" });
    expect(stockAmount({ quantity: 2, unit: null, inStock: true }, { quantity: 6, unit: null })).toEqual({ quantity: 8, unit: null });
  });

  it("takes the new amount when the old one ran out or can't be added", () => {
    expect(stockAmount({ quantity: 1, unit: "l", inStock: false }, { quantity: 2, unit: "l" })).toEqual({ quantity: 2, unit: "l" });
    expect(stockAmount({ quantity: 2, unit: null, inStock: true }, { quantity: 300, unit: "g" })).toEqual({ quantity: 300, unit: "g" });
    expect(stockAmount(null, { quantity: null, unit: null })).toEqual({ quantity: null, unit: null });
  });
});

describe("use-by", () => {
  it("counts days and says them plainly", () => {
    expect(daysLeft("2026-12-20", "2026-12-18")).toBe(2);
    expect(useByLabel("2026-12-18", "2026-12-18")).toBe("Use today");
    expect(useByLabel("2026-12-19", "2026-12-18")).toBe("Use by tomorrow");
    expect(useByLabel("2026-12-21", "2026-12-18")).toBe("Use in 3 days");
    expect(useByLabel("2026-12-17", "2026-12-18")).toBe("A day past");
    expect(useByLabel("2026-12-15", "2026-12-18")).toBe("3 days past");
  });
});
