import { describe, expect, it } from "vitest";
import { addAmounts, convert, parseUnit, scaleAmount, sumAmounts } from "../src/units";

describe("parseUnit", () => {
  it.each([
    ["g", "g"], ["Grams", "g"], ["kg", "kg"], ["Tablespoons", "tbsp"],
    ["tsp.", "tsp"], ["fl oz", "floz"], ["cups", "cup"], ["pcs", "piece"],
  ])("reads %s as %s", (raw, unit) => {
    expect(parseUnit(raw)).toBe(unit);
  });

  it("returns null for unknown units", () => {
    expect(parseUnit("pinch")).toBeNull();
  });
});

describe("convert", () => {
  it("converts within a dimension", () => {
    expect(convert({ quantity: 1.5, unit: "kg" }, "g")).toEqual({ quantity: 1500, unit: "g" });
  });

  it("refuses to convert mass to volume", () => {
    expect(convert({ quantity: 1, unit: "kg" }, "l")).toBeNull();
  });
});

describe("sumAmounts", () => {
  it("merges 200 g and 0.5 kg into 700 g", () => {
    expect(sumAmounts([{ quantity: 200, unit: "g" }, { quantity: 0.5, unit: "kg" }]))
      .toEqual([{ quantity: 700, unit: "g" }]);
  });

  it("moves up to kg past 1000 g", () => {
    expect(sumAmounts([
      { quantity: 200, unit: "g" }, { quantity: 200, unit: "g" }, { quantity: 200, unit: "g" },
      { quantity: 1, unit: "kg" },
    ])).toEqual([{ quantity: 1.6, unit: "kg" }]);
  });

  it("keeps counts and weights apart", () => {
    expect(sumAmounts([{ quantity: 2, unit: "piece" }, { quantity: 300, unit: "g" }]))
      .toEqual([{ quantity: 2, unit: "piece" }, { quantity: 300, unit: "g" }]);
  });

  it("shows US units when asked", () => {
    expect(sumAmounts([{ quantity: 8, unit: "oz" }, { quantity: 8, unit: "oz" }], "us"))
      .toEqual([{ quantity: 1, unit: "lb" }]);
  });
});

describe("scaleAmount", () => {
  it("scales a 4-serving recipe to 6", () => {
    expect(scaleAmount({ quantity: 300, unit: "g" }, 4, 6)).toEqual({ quantity: 450, unit: "g" });
  });
});

describe("addAmounts", () => {
  it("keeps the unit when both are the same", () => {
    expect(addAmounts({ quantity: 2, unit: "tbsp" }, { quantity: 1, unit: "tbsp" })).toEqual({ quantity: 3, unit: "tbsp" });
    expect(addAmounts({ quantity: 1, unit: "cup" }, { quantity: 1, unit: "cup" })).toEqual({ quantity: 2, unit: "cup" });
  });

  it("totals metric amounts in a readable unit", () => {
    expect(addAmounts({ quantity: 200, unit: "g" }, { quantity: 0.5, unit: "kg" })).toEqual({ quantity: 700, unit: "g" });
  });

  it("uses the bigger unit for cups and spoons", () => {
    expect(addAmounts({ quantity: 1, unit: "tbsp" }, { quantity: 3, unit: "tsp" })).toEqual({ quantity: 2, unit: "tbsp" });
  });

  it("won't add a count to a weight", () => {
    expect(addAmounts({ quantity: 2, unit: "piece" }, { quantity: 300, unit: "g" })).toBeNull();
  });
});
