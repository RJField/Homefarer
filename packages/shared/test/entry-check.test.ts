import { describe, expect, it } from "vitest";

import { findDuplicate, spellingSuggestion, tidyEntry } from "../src";

describe("tidyEntry", () => {
  it.each([
    ["Bananas\\", "Bananas"],
    ["  oat milk!! ", "oat milk"],
    ["2 l milk", "2 l milk"],
    ["`eggs`", "eggs"],
  ])("%s", (raw, tidy) => expect(tidyEntry(raw)).toBe(tidy));
});

describe("spellingSuggestion", () => {
  it.each([
    ["Banananas", "Bananas"],
    ["Banansnss", "Bananas"],
    ["Bananss", "Bananas"],
    ["Bannanas", "Bananas"],
    ["brocoli", "broccoli"],
    ["oat mlik", "oat milk"],
    ["yoghrut", "yoghurt"],
    ["Strawberies", "Strawberries"],
  ])("%s → %s", (typed, fixed) => expect(spellingSuggestion(typed)).toBe(fixed));

  it.each(["bananas", "oat milk", "AA batteries", "cold cuts", "Bananas", "Kombucha", "2 lemons", "tahini"])("leaves %s alone", (typed) =>
    expect(spellingSuggestion(typed)).toBeNull(),
  );

  it("knows the family's own words", () => {
    expect(spellingSuggestion("Pomelos", ["pomelo"])).toBeNull();
    expect(spellingSuggestion("Pomellos", ["pomelo"])).toBe("Pomelos");
  });
});

describe("findDuplicate", () => {
  const items = [
    { text: "Bananas", checked: false },
    { text: "milk", checked: true },
    { text: "cold cuts (ham or salami)", checked: false },
  ];
  it("finds the same thing in another form", () => {
    expect(findDuplicate("banana", items)?.text).toBe("Bananas");
    expect(findDuplicate("cold cuts", items)?.text).toBe("cold cuts (ham or salami)");
  });
  it("ignores ticked lines and other things", () => {
    expect(findDuplicate("milk", items)).toBeNull();
    expect(findDuplicate("bread", items)).toBeNull();
  });
});
