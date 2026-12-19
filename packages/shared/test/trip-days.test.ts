import { describe, expect, it } from "vitest";

import { forTripDays } from "../src/trip-days";

describe("forTripDays", () => {
  const meal = (day: string | null) => ({ source: "meal_plan", day });
  it("keeps everything when no days are picked", () => {
    expect(forTripDays([meal("2027-03-04")], null)).toBe(true);
  });
  it("leaves off lines only other days' meals put on the list", () => {
    expect(forTripDays([meal("2027-03-04")], ["2027-03-01"])).toBe(false);
    expect(forTripDays([meal("2027-03-04"), meal("2027-03-01")], ["2027-03-01"])).toBe(true);
  });
  it("keeps lines someone typed or asked for, and meals this person can't see", () => {
    expect(forTripDays([meal("2027-03-04"), { source: "manual", day: null }], ["2027-03-01"])).toBe(true);
    expect(forTripDays([{ source: "chat", day: null }], ["2027-03-01"])).toBe(true);
    expect(forTripDays([meal(null)], ["2027-03-01"])).toBe(true);
    expect(forTripDays(undefined, ["2027-03-01"])).toBe(true);
  });
});
