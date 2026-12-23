import { describe, expect, it } from "vitest";
import { aisleOf } from "../src/aisles";
import { nameIdeas, parseIngredientLine } from "../src/ingredients";
import { buildMiseEnPlace, formatIngredient } from "../src/mise-en-place";
import { recipeNutrition } from "../src/nutrition";
import { parseQuickEntry } from "../src/quick-entry";
import { addAmounts, COUNTED, type CountedUnit } from "../src/units";

describe("counted units", () => {
  it.each(Object.keys(COUNTED) as CountedUnit[])("writes %s so that it reads back the same", (unit) => {
    for (const quantity of [0.5, 1, 1.5, 3]) {
      const i = { quantity, unit, name: "garlic", note: null };
      expect(parseIngredientLine(formatIngredient(i))).toEqual(i);
      // The add box reads plain numbers only.
      if (quantity >= 1) expect(parseQuickEntry(formatIngredient(i).replace("1½", "1.5"))).toEqual({ quantity, unit, text: "garlic" });
    }
  });

  it("adds a unit only to itself", () => {
    expect(addAmounts({ quantity: 3, unit: "clove" }, { quantity: 2, unit: "clove" })).toEqual({ quantity: 5, unit: "clove" });
    expect(addAmounts({ quantity: 3, unit: "clove" }, { quantity: 1, unit: "head" })).toBeNull();
    expect(addAmounts({ quantity: 3, unit: "clove" }, { quantity: 1, unit: "piece" })).toBeNull();
  });

  it("leaves things whose name starts with a counting word alone", () => {
    expect(parseQuickEntry("2 can openers")).toEqual({ quantity: 2, unit: "piece", text: "can openers" });
  });

  it("finds cans in the pantry and fresh ones in produce", () => {
    expect(aisleOf("tomatoes", "can")).toBe("Pantry");
    expect(aisleOf("tomatoes")).not.toBe("Pantry");
  });

  it("keeps a can's size apart from the prep", () => {
    const lines = ["2 x 400g tins chickpeas", "1 tin (400 g) tomatoes, drained"].map((l) => ({ ...parseIngredientLine(l), group: null }));
    expect(buildMiseEnPlace(lines)).toEqual(["1 can tomatoes (400 g): drained.", "Measure out 2 cans chickpeas (400 g each)."]);
  });

  it("weighs a can by its size when the note says it", () => {
    const kcal = (line: string) => recipeNutrition([parseIngredientLine(line)], 1).perServing.kcal;
    expect(kcal("2 x 400g tins chickpeas")).toBeCloseTo(kcal("800 g chickpeas"), 0);
  });
});

describe("nameIdeas", () => {
  const known = ["olive oil", "spring onions", "onions", "oat milk"];
  it("offers names that start with it, then ones with it inside", () => {
    expect(nameIdeas(known, "on")).toEqual(["onions", "spring onions"]);
    expect(nameIdeas(known, "o")).toEqual([]);
  });
  it("is quiet once the name is one of them", () => expect(nameIdeas(known, "Onion")).toEqual([]));
});
