import { describe, expect, it } from "vitest";

import {
  cycleEnd, cycleSpanLabel, cycleStart, DEFAULT_PLAN_CYCLE, hasCycleSpan, isCycleStart, lastWeekDay, nextCycleStart, planCycleLabel, planCycleSchema, type PlanCycle,
  withCycleSpan, withoutCycleSpan,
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

describe("a weekly list's date span", () => {
  it("names the days the cycle covers", () => {
    expect(cycleSpanLabel(DEFAULT_PLAN_CYCLE, "2026-12-14")).toBe("14–20 Dec");
    expect(cycleSpanLabel(DEFAULT_PLAN_CYCLE, "2026-12-28")).toBe("28 Dec – 3 Jan");
    expect(cycleSpanLabel({ ...DEFAULT_PLAN_CYCLE, weeks: 2 }, "2026-12-14")).toBe("14–27 Dec");
  });

  it("replaces the span a list already has, and leaves other names alone", () => {
    expect(withCycleSpan("Weekly groceries", DEFAULT_PLAN_CYCLE, "2026-12-14")).toBe("Weekly groceries · 14–20 Dec");
    expect(withCycleSpan("Weekly groceries · 14–20 Dec", DEFAULT_PLAN_CYCLE, "2026-12-28")).toBe("Weekly groceries · 28 Dec – 3 Jan");
    expect(withoutCycleSpan("Weekly groceries · 28 Dec – 3 Jan")).toBe("Weekly groceries");
    expect(withoutCycleSpan("Weekly groceries · from 10 Jan")).toBe("Weekly groceries");
    expect(hasCycleSpan("Weekly groceries · 14–20 Dec")).toBe(true);
    expect(hasCycleSpan("Weekly groceries")).toBe(false);
    expect(hasCycleSpan("Party · 2024")).toBe(false);
  });
});
