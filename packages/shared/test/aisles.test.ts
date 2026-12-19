import { describe, expect, it } from "vitest";
import { aisleOf } from "../src/aisles";

describe("aisleOf", () => {
  it.each([
    ["Lemons", "Fruit and veg"],
    ["Strawberries", "Fruit and veg"],
    ["baby spinach", "Fruit and veg"],
    ["Ricotta", "Dairy and eggs"],
    ["Oat milk", "Dairy and eggs"],
    ["coconut milk", "Pantry"],
    ["peanut butter", "Pantry"],
    ["Sourdough loaf", "Bakery"],
    ["Dishwasher tabs", "Household"],
    ["chicken thighs", "Meat and fish"],
    ["Free range eggs", "Dairy and eggs"],
    ["rice", "Pantry"],
    ["frozen peas", "Frozen"],
    ["Milch", "Dairy and eggs"],
    ["curry paste", "Pantry"],
    ["tomato paste", "Pantry"],
    ["canned tomatoes", "Pantry"],
    ["crushed tomatoes", "Pantry"],
    ["birthday candles", "Other"],
  ])("puts %j in %s", (text, aisle) => {
    expect(aisleOf(text)).toBe(aisle);
  });
});
