import { describe, expect, it } from "vitest";
import { convert, parseUnit, scaleAmount, sumAmounts } from "../src/units";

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
