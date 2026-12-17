import { describe, expect, it } from "vitest";

import { DEFAULT_PLAN_VIEW, PLAN_VIEWS } from "../src/plan-views";

describe("week plan views", () => {
  it("has only Meals and Events, never a combined view", () => {
    expect(PLAN_VIEWS.map((v) => v.key)).toEqual(["meals", "events"]);
    expect(PLAN_VIEWS.map((v) => v.label.toLowerCase())).not.toContainEqual(expect.stringMatching(/everything|both|all/));
  });

  it("opens on the meal plan", () => {
    expect(DEFAULT_PLAN_VIEW).toBe("meals");
  });
});
