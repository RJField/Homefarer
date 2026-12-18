import { z } from "zod";

import { MEAL_SLOTS, mealSlotSchema, type MealSlot } from "./schemas";

/**
 * Which meals a household plans: on which days of the week, and which of
 * breakfast, lunch and dinner. Set in household settings by the owner and
 * adults. The plan, Home and the add-a-meal screens only offer these, so a
 * family that only plans weekday dinners isn't shown 21 empty slots. Meals
 * already planned outside them still show; nothing is ever hidden or removed.
 */

/** Days of the week as numbers, Monday 1 to Sunday 7 (ISO), in week order. */
export const WEEK_DAYS = [1, 2, 3, 4, 5, 6, 7] as const;
export type WeekDay = (typeof WEEK_DAYS)[number];

export const WEEK_DAY_LABEL: Record<WeekDay, string> = { 1: "Mon", 2: "Tue", 3: "Wed", 4: "Thu", 5: "Fri", 6: "Sat", 7: "Sun" };

export interface MealTimes {
  /** Days of the week, Monday 1 to Sunday 7, in order. Never empty. */
  days: WeekDay[];
  /** Meals of the day, in MEAL_SLOTS order. Never empty. */
  slots: MealSlot[];
}

/** Everything: what a household plans until an adult changes it. */
export const ALL_MEAL_TIMES: MealTimes = { days: [...WEEK_DAYS], slots: [...MEAL_SLOTS] };

/** Quick picks for the days. */
export const MEAL_DAY_PRESETS = [
  { key: "all", label: "Every day", days: [1, 2, 3, 4, 5, 6, 7] },
  { key: "workdays", label: "Workdays", days: [1, 2, 3, 4, 5] },
  { key: "weekend", label: "Weekend", days: [6, 7] },
] as const satisfies readonly { key: string; label: string; days: readonly WeekDay[] }[];

const weekDaySchema = z.number().int().min(1).max(7).transform((d) => d as WeekDay);

/** Takes days and slots in any order, with repeats, and puts them in order. At least one of each. */
export const mealTimesSchema = z
  .object({
    days: z.array(weekDaySchema).min(1).max(7),
    slots: z.array(mealSlotSchema).min(1).max(3),
  })
  .transform(({ days, slots }): MealTimes => ({
    days: WEEK_DAYS.filter((d) => days.includes(d)),
    slots: MEAL_SLOTS.filter((s) => slots.includes(s)),
  }));

/** The day of the week of "2026-12-17", Monday 1 to Sunday 7. */
export function weekDayOf(day: string): WeekDay {
  const sunday0 = new Date(`${day}T12:00:00Z`).getUTCDay();
  return (sunday0 === 0 ? 7 : sunday0) as WeekDay;
}

/** Whether the household plans meals on this day. */
export function plansDay(times: MealTimes, day: string): boolean {
  return times.days.includes(weekDayOf(day));
}

/** Whether the household plans this meal on this day. */
export function plansMeal(times: MealTimes, day: string, slot: MealSlot): boolean {
  return plansDay(times, day) && times.slots.includes(slot);
}

/** How many meals the household plans across these days. */
export function mealsToPlan(times: MealTimes, days: string[]): number {
  return days.filter((d) => plansDay(times, d)).length * times.slots.length;
}

/** The meal to pick first: dinner when it's planned, else the last one that is. */
export function defaultSlot(times: MealTimes): MealSlot {
  return times.slots.includes("dinner") ? "dinner" : times.slots[times.slots.length - 1] ?? "dinner";
}

/** "Every day", "Workdays", "Weekend", or the days themselves: "Mon, Wed, Fri". */
export function mealDaysLabel(days: readonly WeekDay[]): string {
  const preset = MEAL_DAY_PRESETS.find((p) => p.days.length === days.length && p.days.every((d) => days.includes(d)));
  return preset ? preset.label : days.map((d) => WEEK_DAY_LABEL[d]).join(", ");
}

/** "Dinner on workdays", "Breakfast, lunch and dinner every day". */
export function mealTimesLabel(times: MealTimes): string {
  const names = times.slots.map((s, i) => (i === 0 ? s[0]!.toUpperCase() + s.slice(1) : s));
  const meals = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0]!;
  const days = mealDaysLabel(times.days);
  const when = days === "Every day" ? "every day" : days === "Workdays" ? "on workdays" : days === "Weekend" ? "at the weekend" : `on ${days}`;
  return `${meals} ${when}`;
}
