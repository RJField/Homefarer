import { describe, expect, it } from "vitest";
import { lineToJoin, parseAmount } from "../src/quick-entry";

describe("parseAmount", () => {
  it.each([
    ["500 g", { quantity: 500, unit: "g" }],
    ["500g", { quantity: 500, unit: "g" }],
    ["1½ kg", { quantity: 1.5, unit: "kg" }],
    ["1,5 l", { quantity: 1.5, unit: "l" }],
    ["2 cans", { quantity: 2, unit: "can" }],
    ["2 fl oz", { quantity: 2, unit: "floz" }],
    ["3", { quantity: 3, unit: "piece" }],
    ["", null], ["lots", null], ["0", null], ["500 grams of it", null], ["2 big", null],
  ])("reads %j", (raw, expected) => expect(parseAmount(raw)).toEqual(expected));
});

describe("lineToJoin", () => {
  const line = (text: string, quantity: number | null, unit: string | null, checked = false) => ({ text, quantity, unit, checked });
  it("wants the same thing, still to buy, in units that add up", () => {
    const lines = [line("onions", 200, "g"), line("onions", 3, "piece"), line("leeks", 1, "piece", true), line("salt", null, null)];
    expect(lineToJoin(line("Onion", 2, "piece"), lines)).toBe(lines[1]);
    expect(lineToJoin(line("onion", 1, "kg"), lines)).toBe(lines[0]);
    expect(lineToJoin(line("onion", 1, "can"), lines)).toBeUndefined();
    expect(lineToJoin(line("leek", 1, "piece"), lines)).toBeUndefined();
    expect(lineToJoin(line("salt", 500, "g"), lines)).toBe(lines[3]);
  });
});
