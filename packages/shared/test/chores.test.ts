import { describe, expect, it } from "vitest";

import { choreDays, choreFallsOn, choreRecurrence, choreRepeatLabel, choreRepeatSchema, nextChoreDay } from "../src/chores";

describe("choreDays", () => {
  it("gives a one-off chore its day only", () => {
    const c = { startDay: "2026-12-18", repeat: null };
    expect(choreDays(c, "2026-12-01", "2026-12-31")).toEqual(["2026-12-18"]);
    expect(choreDays(c, "2026-12-19", "2026-12-31")).toEqual([]);
  });

  it("counts every few days from the first day", () => {
    const c = { startDay: "2026-12-01", repeat: { every: 3, unit: "day" as const } };
    expect(choreDays(c, "2026-12-05", "2026-12-14")).toEqual(["2026-12-07", "2026-12-10", "2026-12-13"]);
    expect(choreDays(c, "2026-11-01", "2026-12-04")).toEqual(["2026-12-01", "2026-12-04"]);
  });

  it("falls on the picked weekdays, every other week counted from the first week", () => {
    // 2026-12-14 is a Monday.
    const c = { startDay: "2026-12-16", repeat: { every: 2, unit: "week" as const, weekDays: [1, 4] as (1 | 4)[] } };
    expect(choreDays(c, "2026-12-14", "2027-01-03")).toEqual(["2026-12-17", "2026-12-28", "2026-12-31"]);
  });

  it("uses the first day's weekday when none are picked", () => {
    const c = { startDay: "2026-12-15", repeat: { every: 1, unit: "week" as const } };
    expect(choreDays(c, "2026-12-01", "2026-12-31")).toEqual(["2026-12-15", "2026-12-22", "2026-12-29"]);
  });

  it("keeps a monthly chore on its date, or the last day of a shorter month", () => {
    const c = { startDay: "2026-01-31", repeat: { every: 1, unit: "month" as const } };
    expect(choreDays(c, "2026-01-01", "2026-04-30")).toEqual(["2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30"]);
    const six = { startDay: "2026-03-10", repeat: { every: 6, unit: "month" as const } };
    expect(choreDays(six, "2026-04-01", "2027-12-31")).toEqual(["2026-09-10", "2027-03-10", "2027-09-10"]);
  });

  it("finds the next day, even a long way off", () => {
    const yearly = { startDay: "2026-03-10", repeat: { every: 12, unit: "month" as const } };
    expect(nextChoreDay(yearly, "2026-03-11")).toBe("2027-03-10");
    expect(choreFallsOn(yearly, "2027-03-10")).toBe(true);
    expect(choreFallsOn(yearly, "2027-03-11")).toBe(false);
  });
});

describe("choreRepeatSchema", () => {
  it("puts weekdays in order and drops them from other units", () => {
    expect(choreRepeatSchema.parse({ every: 1, unit: "week", weekDays: [5, 1, 5] })).toEqual({ every: 1, unit: "week", weekDays: [1, 5] });
    expect(choreRepeatSchema.parse({ every: 2, unit: "day", weekDays: [1] })).toEqual({ every: 2, unit: "day" });
  });
});

describe("labels and Google rules", () => {
  it("describes the schedule", () => {
    expect(choreRepeatLabel({ startDay: "2026-12-15", repeat: null })).toBe("Once");
    expect(choreRepeatLabel({ startDay: "2026-12-15", repeat: { every: 1, unit: "day" } })).toBe("Every day");
    expect(choreRepeatLabel({ startDay: "2026-12-15", repeat: { every: 2, unit: "week", weekDays: [1, 4] } })).toBe("Every 2 weeks on Mon, Thu");
    expect(choreRepeatLabel({ startDay: "2026-12-15", repeat: { every: 6, unit: "month" } })).toBe("Every 6 months");
  });

  it("writes the matching iCalendar rule", () => {
    expect(choreRecurrence({ startDay: "2026-12-15", repeat: null })).toBeNull();
    expect(choreRecurrence({ startDay: "2026-12-15", repeat: { every: 1, unit: "day" } })).toBe("RRULE:FREQ=DAILY");
    expect(choreRecurrence({ startDay: "2026-12-15", repeat: { every: 2, unit: "week", weekDays: [1, 4] } })).toBe(
      "RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,TH;WKST=MO",
    );
    expect(choreRecurrence({ startDay: "2026-12-15", repeat: { every: 1, unit: "month" } })).toBe("RRULE:FREQ=MONTHLY;BYMONTHDAY=15");
    expect(choreRecurrence({ startDay: "2026-12-30", repeat: { every: 3, unit: "month" } })).toBe(
      "RRULE:FREQ=MONTHLY;INTERVAL=3;BYMONTHDAY=28,29,30;BYSETPOS=-1",
    );
  });
});
