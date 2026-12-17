import { describe, expect, it } from "vitest";
import { buildMiseEnPlace, formatIngredient, formatQuantity } from "../src/mise-en-place";
import type { RecipeIngredient } from "../src/schemas";

const ing = (over: Partial<RecipeIngredient>): RecipeIngredient => ({
  quantity: null, unit: null, name: "x", note: null, group: null, ...over,
});

describe("formatQuantity", () => {
  it.each([[1.5, "1½"], [0.25, "¼"], [1 / 3, "⅓"], [2, "2"], [1.37, "1.37"]])("%s -> %s", (q, s) => {
    expect(formatQuantity(q)).toBe(s);
  });
});

describe("formatIngredient", () => {
  it("leaves out 'piece'", () => {
    expect(formatIngredient({ quantity: 3, unit: "piece", name: "eggs" })).toBe("3 eggs");
  });
  it("shows the unit", () => {
    expect(formatIngredient({ quantity: 0.5, unit: "cup", name: "milk" })).toBe("½ cup milk");
  });
});

describe("buildMiseEnPlace", () => {
  it("gives prepared ingredients their own step and measures out the rest", () => {
    const steps = buildMiseEnPlace([
      ing({ quantity: 1, unit: "piece", name: "large onion", note: "finely chopped" }),
      ing({ quantity: 2, unit: null, name: "cloves garlic", note: "minced" }),
      ing({ quantity: 400, unit: "g", name: "spaghetti" }),
      ing({ quantity: 1, unit: "tbsp", name: "olive oil" }),
      ing({ name: "parmesan", note: "freshly grated" }),
      ing({ quantity: 1, unit: "piece", name: "tomato", note: "ripe" }),
    ]);
    expect(steps).toEqual([
      "1 large onion: finely chopped.",
      "2 cloves garlic: minced.",
      "Parmesan: freshly grated.",
      "Measure out 400 g spaghetti, 1 tbsp olive oil, 1 tomato.",
    ]);
  });

  it("measures out per group", () => {
    const steps = buildMiseEnPlace([
      ing({ quantity: 200, unit: "g", name: "flour", group: "For the dough" }),
      ing({ quantity: 100, unit: "ml", name: "cream", group: "For the sauce:" }),
    ]);
    expect(steps).toEqual(["For the dough: measure out 200 g flour.", "For the sauce: measure out 100 ml cream."]);
  });
});
