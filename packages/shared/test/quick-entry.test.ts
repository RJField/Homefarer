import { describe, expect, it } from "vitest";
import { formatAmount, parseQuickEntry } from "../src/quick-entry";

describe("parseQuickEntry", () => {
  it.each([
    ["milk", { text: "milk", quantity: null, unit: null }],
    ["2 l milk", { text: "milk", quantity: 2, unit: "l" }],
    ["500g flour", { text: "flour", quantity: 500, unit: "g" }],
    ["1,5 kg potatoes", { text: "potatoes", quantity: 1.5, unit: "kg" }],
    ["6 eggs", { text: "eggs", quantity: 6, unit: "piece" }],
    ["2 large eggs", { text: "large eggs", quantity: 2, unit: "piece" }],
    ["  3   tbsp   olive oil ", { text: "olive oil", quantity: 3, unit: "tbsp" }],
  ])("reads %j", (raw, expected) => {
    expect(parseQuickEntry(raw)).toEqual(expected);
  });
});

describe("formatAmount", () => {
  it("hides the unit for counted items", () => {
    expect(formatAmount(6, "piece")).toBe("6");
  });

  it("shows other units", () => {
    expect(formatAmount(1.5, "kg")).toBe("1½ kg");
    expect(formatAmount(2.25, "cup")).toBe("2¼ cup");
  });

  it("is empty without a quantity", () => {
    expect(formatAmount(null, null)).toBe("");
  });
});
