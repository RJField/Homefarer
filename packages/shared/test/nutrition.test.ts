import { describe, expect, it } from "vitest";

import { normalizeFoodText } from "../src/dietary";
import { parseIngredientLine, singular } from "../src/ingredients";
import { foodFor, ingredientGrams, matchFood, recipeNutrition } from "../src/nutrition";
import { FOODS } from "../src/nutrition-data";

const lines = (...l: string[]) => l.map(parseIngredientLine);
const key = (n: string) => normalizeFoodText(n).split(" ").map(singular).join(" ");

describe("the food table", () => {
  it("has a source for every food", () => {
    for (const f of FOODS) expect(f.source, f.names[0]).toMatch(/^(\d{5}|label)$/);
    // Almost everything comes straight from SR28.
    expect(FOODS.filter((f) => f.source === "label").length).toBeLessThan(20);
  });

  it("gives every name to one food only", () => {
    const owner = new Map<string, string>();
    for (const f of FOODS) {
      for (const n of f.names) {
        const k = key(n);
        const was = owner.get(k);
        if (was && was !== f.names[0]) throw new Error(`"${n}" is both ${was} and ${f.names[0]}`);
        owner.set(k, f.names[0]!);
      }
    }
  });

  it("has numbers that hang together", () => {
    for (const f of FOODS) {
      const n = f.per100g;
      const name = f.names[0];
      expect(n.sugar, name).toBeLessThanOrEqual(n.carbs);
      expect(n.satFat, name).toBeLessThanOrEqual(n.fat + 0.05);
      expect(n.protein + n.carbs + n.fat, name).toBeLessThanOrEqual(101);
      // Energy from protein, carbs, fibre and fat (4, 4, 2, 9 kcal a gram), within a margin for
      // each food's own factors (SR28 uses lower ones for some vegetables, so very light foods are left out). Drinks with alcohol get their energy from it, so they're left out.
      // SR28 gives dried spices and cocoa their own, much lower, factors, so they're left out too.
      if (!["alcohol", "herb-spice"].includes(f.group) && n.kcal > 60 && name !== "cocoa") {
        const atwater = 4 * n.protein + 4 * (n.carbs - n.fibre) + 2 * n.fibre + 9 * n.fat;
        expect(Math.abs(atwater - n.kcal) / n.kcal, name).toBeLessThan(0.25);
      }
      if (f.density !== undefined) expect(f.density, name).toBeGreaterThan(0.02); // A cup of dill sprigs weighs 9 g.
      if (f.density !== undefined) expect(f.density, name).toBeLessThan(2);
    }
  });

  it("matches SR28 for a few well-known foods", () => {
    const get = (n: string) => matchFood(n)!;
    expect(get("butter")).toMatchObject({ source: "01145", per100g: { kcal: 717, fat: 81.1 } });
    expect(get("onion")).toMatchObject({ source: "11282", per100g: { kcal: 40, carbs: 9.3 } });
    expect(get("olive oil").per100g.kcal).toBe(884);
    expect(get("egg").each).toBe(50);
    expect(get("garlic").each).toBe(3);
  });
});

describe("matchFood", () => {
  it("prefers the longest name", () => {
    expect(matchFood("extra virgin olive oil")?.names[0]).toBe("olive oil");
    expect(matchFood("sweet potatoes")?.names[0]).toBe("sweet potato");
    expect(matchFood("chicken stock")?.names[0]).toBe("stock");
    expect(matchFood("peanut butter")?.names[0]).toBe("peanut butter");
    expect(matchFood("tinned butter beans")?.names[0]).toBe("butter bean");
    expect(matchFood("coconut milk")?.names[0]).toBe("coconut milk");
    expect(matchFood("black pepper")?.group).toBe("herb-spice");
    expect(matchFood("red pepper")?.group).toBe("veg");
    expect(matchFood("smoked paprika")?.group).toBe("herb-spice");
    expect(matchFood("kaffir lime leaves")?.group).toBe("herb-spice");
  });

  it("reads plurals, accents and German", () => {
    expect(matchFood("Tomatoes")?.names[0]).toBe("tomato");
    expect(matchFood("crème fraîche")?.names[0]).toBe("creme fraiche");
    expect(matchFood("Kichererbsen")?.names[0]).toBe("chickpea");
    expect(matchFood("Zwiebeln")?.names[0]).toBe("onion");
    expect(matchFood("rote Paprika")?.names[0]).toBe("bell pepper");
  });

  it("tells counted peppers from the spice", () => {
    expect(foodFor(parseIngredientLine("2 peppers, sliced"))?.names[0]).toBe("bell pepper");
    expect(foodFor(parseIngredientLine("1 tsp pepper"))?.names[0]).toBe("black pepper");
    expect(foodFor(parseIngredientLine("salt and pepper"))?.names[0]).toBe("salt");
  });

  it("knows nothing about made-up things", () => {
    expect(matchFood("unicorn dust")).toBeNull();
  });
});

describe("ingredientGrams", () => {
  const g = (line: string) => {
    const ing = parseIngredientLine(line);
    return ingredientGrams(ing, foodFor(ing));
  };
  it("weighs, measures and counts", () => {
    expect(g("200 g spaghetti")).toBe(200);
    expect(g("1 kg potatoes")).toBe(1000);
    expect(g("2 onions")).toBe(220);
    expect(g("3 cloves garlic")).toBe(9);
    expect(g("1 can chickpeas")).toBe(240);
    expect(Math.round(g("2 tbsp olive oil")!)).toBe(27);
    expect(Math.round(g("1 cup flour")!)).toBe(125);
    expect(g("a pinch of salt")).toBeCloseTo(0.4);
  });
  it("gives a little for to-taste and nothing for the unknown", () => {
    expect(g("salt")).toBe(1);
    expect(g("olive oil, for drizzling")).toBe(5);
    expect(g("some broccoli")).toBeNull();
  });
});

describe("recipeNutrition", () => {
  const chilli = recipeNutrition(
    lines("500 g beef mince", "1 onion", "2 cloves garlic", "1 can kidney beans", "400 g chopped tomatoes", "1 tsp cumin", "1 tbsp olive oil", "salt"),
    4,
  );

  it("estimates one serving", () => {
    // By hand from SR28: mince 1270 kcal, onion 44, garlic 9, beans 307, tomatoes 72, cumin 8, oil 121: 1831 for 4.
    expect(chilli.perServing.kcal).toBeGreaterThan(440);
    expect(chilli.perServing.kcal).toBeLessThan(480);
    expect(chilli.perServing.protein).toBeGreaterThan(25);
    expect(chilli.perServing.fibre).toBeGreaterThan(4);
  });

  it("knows the groups and the fruit and veg", () => {
    expect(chilli.groups["red-meat"]).toBe(125);
    expect(chilli.vegPortions).toBeGreaterThan(1);
  });

  it("shows how each ingredient was read", () => {
    expect(chilli.ingredients[0]).toEqual({ name: "beef mince", food: "beef mince", group: "red-meat", grams: 500 });
  });

  it("says what it couldn't read", () => {
    const r = recipeNutrition(lines("2 dragon fruit", "100 g rice", "some broccoli"), 2);
    expect(r.coverage).toEqual({ read: 1, of: 3, missing: ["dragon fruit", "some broccoli"] });
  });
});
