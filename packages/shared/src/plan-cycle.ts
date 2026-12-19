import { z } from "zod";

import { weekDayOf, type WeekDay } from "./meal-times";

/**
 * The household's planning cycle: how often, and on which day, a new round of
 * planning starts. Each cycle gets its own check-in, and the grocery list is
 * reset for it: either the same list with what was ticked off cleared, or a
 * new list that takes over whatever wasn't bought. Set in the Kitchen's
 * settings by the owner. Days are "2026-12-17" strings throughout.
 */
export interface PlanCycle {
  /** The day of the week a cycle starts, Monday 1 to Sunday 7. */
  startDay: WeekDay;
  /** Weeks in a cycle: every week, or every other week. */
  weeks: 1 | 2;
  /**
   * A day a cycle started on, always a `startDay`. With two-week cycles it
   * says which week is the first of the pair.
   */
  anchor: string;
  /**
   * What happens to the grocery list when a new cycle starts. "same": the
   * same list carries on, with what was ticked off cleared away. "fresh": a
   * new list, which takes over everything not yet bought; the last one stays
   * as a record of what was.
   */
  list: "same" | "fresh";
}

export const PLAN_CYCLE_LIST_MODES = ["same", "fresh"] as const;

/** Every week from Monday, one list: what a household has until the owner changes it. */
export const DEFAULT_PLAN_CYCLE: PlanCycle = { startDay: 1, weeks: 1, anchor: "2024-01-01", list: "same" };

function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** The latest day on or before `day` that falls on `weekDay`. */
export function lastWeekDay(day: string, weekDay: WeekDay): string {
  return addDays(day, -((weekDayOf(day) - weekDay + 7) % 7));
}

/** The first day of the cycle `day` falls in. */
export function cycleStart(cycle: PlanCycle, day: string): string {
  const start = lastWeekDay(day, cycle.startDay);
  if (cycle.weeks === 1) return start;
  const weeksSince = Math.round(daysBetween(lastWeekDay(cycle.anchor, cycle.startDay), start) / 7);
  return ((weeksSince % 2) + 2) % 2 === 0 ? start : addDays(start, -7);
}

/** The last day of the cycle that starts on `start`. */
export function cycleEnd(cycle: PlanCycle, start: string): string {
  return addDays(start, cycle.weeks * 7 - 1);
}

/** The day the next cycle after the one `day` is in starts. */
export function nextCycleStart(cycle: PlanCycle, day: string): string {
  return addDays(cycleStart(cycle, day), cycle.weeks * 7);
}

/** Whether a cycle starts on this day. */
export function isCycleStart(cycle: PlanCycle, day: string): boolean {
  return cycleStart(cycle, day) === day;
}

/** "Every Monday", "Every other Sunday". */
export function planCycleLabel(cycle: PlanCycle): string {
  const day = WEEK_DAY_LONG[cycle.startDay];
  return cycle.weeks === 1 ? `Every ${day}` : `Every other ${day}`;
}

export const WEEK_DAY_LONG: Record<WeekDay, string> = {
  1: "Monday", 2: "Tuesday", 3: "Wednesday", 4: "Thursday", 5: "Friday", 6: "Saturday", 7: "Sunday",
};

/** Takes a cycle as the app sends it and moves the anchor onto the start day, so it always marks a real start. */
export const planCycleSchema = z
  .object({
    startDay: z.number().int().min(1).max(7).transform((d) => d as WeekDay),
    weeks: z.union([z.literal(1), z.literal(2)]),
    anchor: z.iso.date(),
    list: z.enum(PLAN_CYCLE_LIST_MODES),
  })
  .transform((c): PlanCycle => ({ ...c, anchor: lastWeekDay(c.anchor, c.startDay) }));

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function dayMonth(day: string): [number, string] {
  const [, m, d] = day.split("-").map(Number);
  return [d!, MONTHS[m! - 1]!];
}

/** The days a cycle covers, for a list's name: "14–20 Dec", or "29 Dec – 4 Jan" across months. */
export function cycleSpanLabel(cycle: PlanCycle, start: string): string {
  const [d1, m1] = dayMonth(start);
  const [d2, m2] = dayMonth(cycleEnd(cycle, start));
  return m1 === m2 ? `${d1}–${d2} ${m2}` : `${d1} ${m1} – ${d2} ${m2}`;
}

/** A " · 14–20 Dec" span, or the " · from 14 Dec" older lists were given, at the end of a list's name. */
const SPAN_SUFFIX = / · (?:from \d{1,2} [A-Z][a-z]{2}|\d{1,2}(?: [A-Z][a-z]{2})?(?: – |–)\d{1,2} [A-Z][a-z]{2})$/;

/** Whether a list's name ends with the cycle's days, so it's one to keep up to date. */
export function hasCycleSpan(name: string): boolean {
  return SPAN_SUFFIX.test(name);
}

/** A list's name without the days it was for: "Weekly groceries · 14–20 Dec" is "Weekly groceries". */
export function withoutCycleSpan(name: string): string {
  return name.replace(SPAN_SUFFIX, "");
}

/** A weekly list's name with the days of the cycle it's for: "Weekly groceries · 14–20 Dec". */
export function withCycleSpan(name: string, cycle: PlanCycle, start: string): string {
  return `${withoutCycleSpan(name)} · ${cycleSpanLabel(cycle, start)}`;
}
