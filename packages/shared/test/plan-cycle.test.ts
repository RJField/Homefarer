import { describe, expect, it } from "vitest";

import {
  cycleEnd, cycleStart, DEFAULT_PLAN_CYCLE, isCycleStart, lastWeekDay, nextCycleStart, planCycleLabel, planCycleSchema, type PlanCycle,
} from "../src/plan-cycle";

// 2026-12-14 is a Monday; 2026-12-20 a Sunday.
describe("the household's planning cycle", () => {
  it("starts every Monday until someone changes it", () => {
    expect(cycleStart(DEFAULT_PLAN_CYCLE, "2026-12-18")).toBe("2026-12-14");
    expect(cycleStart(DEFAULT_PLAN_CYCLE, "2026-12-14")).toBe("2026-12-14");
    expect(cycleStart(DEFAULT_PLAN_CYCLE, "2026-12-20")).toBe("2026-12-14");
    expect(cycleEnd(DEFAULT_PLAN_CYCLE, "2026-12-14")).toBe("2026-12-20");
    expect(nextCycleStart(DEFAULT_PLAN_CYCLE, "2026-12-18")).toBe("2026-12-21");
    expect(planCycleLabel(DEFAULT_PLAN_CYCLE)).toBe("Every Monday");
  });

  it("starts on another day of the week", () => {
    const saturday: PlanCycle = { ...DEFAULT_PLAN_CYCLE, startDay: 6 };
    expect(cycleStart(saturday, "2026-12-18")).toBe("2026-12-12");
    expect(cycleStart(saturday, "2026-12-19")).toBe("2026-12-19");
    expect(isCycleStart(saturday, "2026-12-19")).toBe(true);
    expect(isCycleStart(saturday, "2026-12-14")).toBe(false);
  });

  it("runs every other week from the anchor", () => {
    const fortnight: PlanCycle = { ...DEFAULT_PLAN_CYCLE, weeks: 2, anchor: "2026-12-07" };
    expect(cycleStart(fortnight, "2026-12-07")).toBe("2026-12-07");
    expect(cycleStart(fortnight, "2026-12-18")).toBe("2026-12-07");
    expect(cycleStart(fortnight, "2026-12-21")).toBe("2026-12-21");
    expect(cycleStart(fortnight, "2026-11-30")).toBe("2026-11-23");
    expect(isCycleStart(fortnight, "2026-12-14")).toBe(false);
    expect(cycleEnd(fortnight, "2026-12-07")).toBe("2026-12-20");
    expect(nextCycleStart(fortnight, "2026-12-18")).toBe("2026-12-21");
    expect(planCycleLabel({ ...fortnight, startDay: 7 })).toBe("Every other Sunday");
  });

  it("moves the anchor onto the start day", () => {
    expect(lastWeekDay("2026-12-18", 1)).toBe("2026-12-14");
    const parsed = planCycleSchema.parse({ startDay: 7, weeks: 2, anchor: "2026-12-18", list: "fresh" });
    expect(parsed).toEqual({ startDay: 7, weeks: 2, anchor: "2026-12-13", list: "fresh" });
    expect(planCycleSchema.safeParse({ startDay: 8, weeks: 1, anchor: "2026-12-18", list: "same" }).success).toBe(false);
    expect(planCycleSchema.safeParse({ startDay: 1, weeks: 3, anchor: "2026-12-18", list: "same" }).success).toBe(false);
  });
});
