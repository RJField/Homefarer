import { describe, expect, it } from "vitest";
import { ingredientKey, parseIngredientLine } from "../src/ingredients";

describe("parseIngredientLine", () => {
  it.each([
    ["2 cups flour", { quantity: 2, unit: "cup", name: "flour", note: null }],
    ["1 1/2 cups flour, sifted", { quantity: 1.5, unit: "cup", name: "flour", note: "sifted" }],
    ["½ tsp salt", { quantity: 0.5, unit: "tsp", name: "salt", note: null }],
    ["1½ tbsp olive oil", { quantity: 1.5, unit: "tbsp", name: "olive oil", note: null }],
    ["200g butter (softened)", { quantity: 200, unit: "g", name: "butter", note: "softened" }],
    ["200 g (7 oz) dark chocolate", { quantity: 200, unit: "g", name: "dark chocolate", note: null }],
    ["3 eggs", { quantity: 3, unit: "piece", name: "eggs", note: null }],
    ["1 large onion, finely chopped", { quantity: 1, unit: "piece", name: "large onion", note: "finely chopped" }],
    ["2 cloves garlic", { quantity: 2, unit: "clove", name: "garlic", note: null }],
    ["1/2 cup of milk", { quantity: 0.5, unit: "cup", name: "milk", note: null }],
    ["2-3 carrots", { quantity: 3, unit: "piece", name: "carrots", note: null }],
    ["a pinch of nutmeg", { quantity: 1, unit: "pinch", name: "nutmeg", note: null }],
    ["Salt and pepper to taste", { quantity: null, unit: null, name: "Salt and pepper to taste", note: null }],
    ["- 500 ml stock", { quantity: 500, unit: "ml", name: "stock", note: null }],
    ["1,5 kg Kartoffeln", { quantity: 1.5, unit: "kg", name: "Kartoffeln", note: null }],
    ["2 EL Speisestärke", { quantity: 2, unit: "tbsp", name: "Speisestärke", note: null }],
    ["1 TL Vanillezucker", { quantity: 1, unit: "tsp", name: "Vanillezucker", note: null }],
    ["1 Prise(n) Zimt", { quantity: 1, unit: "prise", name: "Zimt", note: null }],
    ["4 boneless, skinless chicken breasts", { quantity: 4, unit: "piece", name: "boneless, skinless chicken breasts", note: null }],
    ["2 large, ripe tomatoes, diced", { quantity: 2, unit: "piece", name: "large, ripe tomatoes", note: "diced" }],
    ["4 strips bacon, chopped", { quantity: 4, unit: "strip", name: "bacon", note: "chopped" }],
    ["3 garlic cloves, crushed", { quantity: 3, unit: "clove", name: "garlic", note: "crushed" }],
    ["6 whole cloves", { quantity: 6, unit: "piece", name: "whole cloves", note: null }],
    ["5 cloves", { quantity: 5, unit: "piece", name: "cloves", note: null }],
    ["1 (14 oz) can black beans, drained", { quantity: 1, unit: "can", name: "black beans", note: "14 oz, drained" }],
    ["2 x 400g tins of chickpeas (rinsed), drained", { quantity: 2, unit: "can", name: "chickpeas", note: "400 g each, rinsed, drained" }],
    ["400g tin chopped tomatoes", { quantity: 1, unit: "can", name: "chopped tomatoes", note: "400 g" }],
    ["1 tin (400 g) coconut milk", { quantity: 1, unit: "can", name: "coconut milk", note: "400 g" }],
    ["1 can (800 g / 28 oz) diced tomatoes", { quantity: 1, unit: "can", name: "diced tomatoes", note: "800 g" }],
    ["1 (28 oz / 800 g) can diced tomatoes", { quantity: 1, unit: "can", name: "diced tomatoes", note: "28 oz" }],
    ["a small bunch of parsley", { quantity: 1, unit: "bunch", name: "parsley", note: "small" }],
    ["2 Zehen Knoblauch", { quantity: 2, unit: "zehe", name: "Knoblauch", note: null }],
    ["1 Päckchen Backpulver", { quantity: 1, unit: "päckchen", name: "Backpulver", note: null }],
    ["2 cans", { quantity: 2, unit: "piece", name: "cans", note: null }],
  ])("reads %j", (line, expected) => {
    expect(parseIngredientLine(line)).toEqual(expected);
  });
});

describe("ingredientKey", () => {
  it.each([
    ["Tomatoes", "tomato"],
    ["tomato", "tomato"],
    ["Berries", "berry"],
    ["eggs", "egg"],
    ["peaches", "peach"],
    ["Swiss chard", "swiss chard"],
    ["glass", "glass"],
    ["cloves garlic", "clove garlic"],
    ["cloves of garlic", "clove garlic"],
    ["large onions", "onion"],
    ["fresh basil", "basil"],
    ["asparagus", "asparagus"],
  ])("%s -> %s", (name, key) => {
    expect(ingredientKey(name)).toBe(key);
  });

  it("gives the same key when run again, so saved keys still match", () => {
    for (const n of ["Tomatoes", "cloves of garlic", "large onions", "Berries", "peaches"]) {
      expect(ingredientKey(ingredientKey(n))).toBe(ingredientKey(n));
    }
  });
});
