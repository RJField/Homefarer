import { describe, expect, it } from "vitest";

import { ovenInPrep } from "../src/mise-en-place";

describe("ovenInPrep", () => {
  it("moves a preheat step to the start of the prep", () => {
    const r = ovenInPrep({ prepSteps: ["Halve the potatoes."], steps: ["Preheat the oven to 200°C.", "Roast the potatoes for 40 minutes."] });
    expect(r.prepSteps).toEqual(["Preheat the oven to 200°C.", "Halve the potatoes."]);
    expect(r.steps).toEqual(["Roast the potatoes for 40 minutes."]);
  });

  it("takes the preheat sentence out of a longer step and keeps the rest", () => {
    const r = ovenInPrep({ prepSteps: [], steps: ["Brown the mince. Meanwhile, heat the oven to 180C fan.", "Bake for 30 minutes."] });
    expect(r.prepSteps).toEqual(["Heat the oven to 180C fan."]);
    expect(r.steps).toEqual(["Brown the mince.", "Bake for 30 minutes."]);
  });

  it("adds one when a step bakes at a temperature but never says to turn the oven on", () => {
    expect(ovenInPrep({ prepSteps: ["Chop the onion."], steps: ["Bake in a preheated oven at 190 °C for 25 minutes."] }).prepSteps).toEqual([
      "Heat the oven to 190°C.",
      "Chop the onion.",
    ]);
    expect(ovenInPrep({ prepSteps: [], steps: ["Roast at 400°F for an hour."] }).prepSteps).toEqual(["Heat the oven to 400°F."]);
    expect(ovenInPrep({ prepSteps: [], steps: ["Bake at gas mark 6 for 20 minutes."] }).prepSteps).toEqual(["Heat the oven to gas mark 6."]);
  });

  it("moves a preheat step further down the prep to the top", () => {
    const r = ovenInPrep({ prepSteps: ["Chop the onion.", "Grate the cheese.", "Heat the oven to 190°C."], steps: ["Bake for 45 minutes."] });
    expect(r.prepSteps).toEqual(["Heat the oven to 190°C.", "Chop the onion.", "Grate the cheese."]);
  });

  it("leaves prep that already starts with the oven alone", () => {
    const r = { prepSteps: ["Heat the oven to 190°C."], steps: ["Bake for 45 minutes."] };
    expect(ovenInPrep(r)).toBe(r);
  });

  it("leaves recipes without an oven alone", () => {
    const r = { prepSteps: ["Slice the garlic."], steps: ["Warm the oil and garlic in a wide pan.", "Simmer for 15 minutes."] };
    expect(ovenInPrep(r)).toBe(r);
  });
});
