import { z } from "zod";

import { WEEK_DAY_LABEL, weekDayOf, type WeekDay } from "./meal-times";
import { daySchema, timeOfDaySchema } from "./schemas";

/**
 * Chores and maintenance: jobs around the home that come back, such as
 * "Bins out" every Tuesday, "Clean the gutters" every 6 months or "Flea
 * treatment for Biscuit" every month. A chore belongs to the household and
 * repeats on a schedule; each time it comes up (one day on the schedule) has
 * its own status and comments.
 *
 * Today someone picks who does a chore by hand: one person, or several who
 * share it ("Sam and Alex tidy the playroom"). A shared chore has one status
 * for each time it comes up, so when any of them ticks it off it's done for
 * all of them. How chores are assigned is meant to become a household choice
 * later (taking turns, sharing them out fairly), so each time a chore comes
 * up carries its own people in the app's answers.
 */

export const CHORE_REPEAT_UNITS = ["day", "week", "month"] as const;
export type ChoreRepeatUnit = (typeof CHORE_REPEAT_UNITS)[number];

/**
 * How often a chore comes back, counted from its first day. Weekly chores
 * can fall on several days of the week; monthly ones fall on the first day's
 * date, or the last day of shorter months.
 */
export interface ChoreRepeat {
  every: number;
  unit: ChoreRepeatUnit;
  /** For weekly chores: days of the week, Monday 1 to Sunday 7, in order. */
  weekDays?: WeekDay[];
}

export const CHORE_STATUSES = ["open", "started", "done", "skipped"] as const;
export type ChoreStatus = (typeof CHORE_STATUSES)[number];

export const CHORE_STATUS_LABEL: Record<ChoreStatus, string> = {
  open: "To do",
  started: "Started",
  done: "Done",
  skipped: "Skipped",
};

export const choreRepeatSchema = z
  .object({
    every: z.number().int().min(1).max(366),
    unit: z.enum(CHORE_REPEAT_UNITS),
    weekDays: z.array(z.number().int().min(1).max(7)).max(7).optional(),
  })
  .transform((r): ChoreRepeat => {
    if (r.unit !== "week") return { every: r.every, unit: r.unit };
    const days = [...new Set(r.weekDays ?? [])].sort((a, b) => a - b) as WeekDay[];
    return { every: r.every, unit: "week", ...(days.length ? { weekDays: days } : {}) };
  });

/** People on a chore, each once, in the order picked. */
export const assigneeIdsSchema = z
  .array(z.string().min(1))
  .max(50)
  .transform((ids) => [...new Set(ids)]);

const choreFields = {
  title: z.string().trim().min(1).max(200),
  notes: z.string().trim().max(2000).nullable(),
  /** First day it's due. Repeats count from here. */
  startDay: daySchema,
  /** Null: any time that day. */
  time: timeOfDaySchema.nullable(),
  /** Null: it happens once. */
  repeat: choreRepeatSchema.nullable(),
  /** Who does it, picked by hand: one person, several, or nobody yet (empty). */
  assigneeIds: assigneeIdsSchema,
  /** A pet the chore is for, such as a walk or a vet visit. */
  petId: z.uuid().nullable(),
};

export const createChoreSchema = z.object({
  ...choreFields,
  notes: choreFields.notes.default(null),
  time: choreFields.time.default(null),
  repeat: choreFields.repeat.default(null),
  assigneeIds: choreFields.assigneeIds.default([]),
  petId: choreFields.petId.default(null),
});
export type CreateChore = z.input<typeof createChoreSchema>;

export const updateChoreSchema = z.object(choreFields).partial();
export type UpdateChore = z.input<typeof updateChoreSchema>;

/** A change to one time a chore comes up. */
export const choreDayUpdateSchema = z.object({ status: z.enum(CHORE_STATUSES) });

export const choreCommentSchema = z.object({ body: z.string().trim().min(1).max(2000) });

export const choreRangeSchema = z
  .object({ from: daySchema, to: daySchema })
  .refine((r) => r.from <= r.to && dayNumber(r.to) - dayNumber(r.from) <= 62, { message: "At most 62 days" });

// ---- Days a chore falls on --------------------------------------------------------------

/** Days since 1970-01-01 for a "YYYY-MM-DD" day. */
function dayNumber(day: string): number {
  return Math.round(Date.parse(`${day}T00:00:00Z`) / 86_400_000);
}

function fromNumber(n: number): string {
  return new Date(n * 86_400_000).toISOString().slice(0, 10);
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
}

/** The weekdays a weekly chore falls on: the ones picked, or its first day's. */
export function choreWeekDays(c: { startDay: string; repeat: ChoreRepeat | null }): WeekDay[] {
  return c.repeat?.weekDays?.length ? c.repeat.weekDays : [weekDayOf(c.startDay)];
}

/** Every day from `from` to `to` (both included) that the chore falls on. */
export function choreDays(c: { startDay: string; repeat: ChoreRepeat | null }, from: string, to: string): string[] {
  const start = dayNumber(c.startDay);
  const first = Math.max(start, dayNumber(from));
  const last = dayNumber(to);
  if (first > last) return [];
  const out: string[] = [];
  const r = c.repeat;
  if (!r) return c.startDay >= from && c.startDay <= to ? [c.startDay] : [];

  if (r.unit === "day") {
    const offset = (first - start) % r.every;
    for (let n = offset === 0 ? first : first + (r.every - offset); n <= last; n += r.every) out.push(fromNumber(n));
    return out;
  }

  if (r.unit === "week") {
    const days = new Set(choreWeekDays(c));
    // Weeks start on Monday; count them from the week the chore starts in.
    const startMonday = start - (weekDayOf(c.startDay) - 1);
    for (let n = first; n <= last; n++) {
      const day = fromNumber(n);
      const week = Math.floor((n - startMonday) / 7);
      if (week % r.every === 0 && days.has(weekDayOf(day))) out.push(day);
    }
    return out;
  }

  // Monthly, on the first day's date or the last day of a shorter month.
  const [sy, sm, sd] = c.startDay.split("-").map(Number) as [number, number, number];
  const [fy, fm] = fromNumber(first).split("-").map(Number) as [number, number];
  let months = (fy - sy) * 12 + (fm - sm);
  months += (r.every - (months % r.every)) % r.every;
  for (; ; months += r.every) {
    const y = sy + Math.floor((sm - 1 + months) / 12);
    const m = (sm - 1 + months) % 12;
    const d = Math.min(sd, daysInMonth(y, m));
    const n = dayNumber(`${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`);
    if (n > last) return out;
    if (n >= first) out.push(fromNumber(n));
  }
}

/** Whether the chore falls on this day. */
export function choreFallsOn(c: { startDay: string; repeat: ChoreRepeat | null }, day: string): boolean {
  return choreDays(c, day, day).length === 1;
}

/** The first day on or after `day` that the chore falls on, looking up to two years ahead. */
export function nextChoreDay(c: { startDay: string; repeat: ChoreRepeat | null }, day: string): string | null {
  const from = day > c.startDay ? day : c.startDay;
  // Look a step at a time, so even yearly chores are found without listing two years of days.
  for (let n = 0; n < 12; n++) {
    const a = fromNumber(dayNumber(from) + n * 62);
    const b = fromNumber(dayNumber(a) + 61);
    const found = choreDays(c, a, b)[0];
    if (found) return found;
  }
  return null;
}

/** "Once", "Every day", "Every 2 weeks on Mon, Thu", "Every month". */
export function choreRepeatLabel(c: { startDay: string; repeat: ChoreRepeat | null }): string {
  const r = c.repeat;
  if (!r) return "Once";
  const unit = r.every === 1 ? r.unit : `${r.every} ${r.unit}s`;
  if (r.unit !== "week") return `Every ${unit}`;
  const days = choreWeekDays(c);
  const on = days.length === 7 ? "every day" : days.map((d) => WEEK_DAY_LABEL[d]).join(", ");
  return `Every ${unit} on ${on}`;
}

// ---- Google Calendar ---------------------------------------------------------------------

const RRULE_DAY: Record<WeekDay, string> = { 1: "MO", 2: "TU", 3: "WE", 4: "TH", 5: "FR", 6: "SA", 7: "SU" };

/**
 * The chore's schedule as an iCalendar rule, for a repeating Google Calendar
 * event, or null for a chore that happens once. The event should start on the
 * chore's first real day (`nextChoreDay(c, c.startDay)`): Google counts the
 * start as a time even when the rule wouldn't.
 */
export function choreRecurrence(c: { startDay: string; repeat: ChoreRepeat | null }): string | null {
  const r = c.repeat;
  if (!r) return null;
  const interval = r.every > 1 ? `;INTERVAL=${r.every}` : "";
  if (r.unit === "day") return `RRULE:FREQ=DAILY${interval}`;
  if (r.unit === "week") return `RRULE:FREQ=WEEKLY${interval};BYDAY=${choreWeekDays(c).map((d) => RRULE_DAY[d]).join(",")};WKST=MO`;
  const date = Number(c.startDay.slice(8, 10));
  if (date <= 28) return `RRULE:FREQ=MONTHLY${interval};BYMONTHDAY=${date}`;
  // The 29th to 31st fall on the last day of shorter months, as in the app.
  const candidates = Array.from({ length: date - 27 }, (_, i) => 28 + i).join(",");
  return `RRULE:FREQ=MONTHLY${interval};BYMONTHDAY=${candidates};BYSETPOS=-1`;
}

// ---- Cooking as a chore -----------------------------------------------------------------

/**
 * Each meal on the household's plan comes with chore slots: someone to cook
 * it and, when the household wants, someone to clean up after. They are
 * ordinary one-off chores linked to the meal, made and kept in step by the
 * app, so they show on the Chores tab, take a status and comments, and go
 * into the person's Google calendar.
 */
export const MEAL_CHORE_ROLES = ["cook", "clean_up"] as const;
export type MealChoreRole = (typeof MEAL_CHORE_ROLES)[number];

export interface MealChoreSettings {
  /** Every household meal needs a cook. */
  cook: boolean;
  /** Every household meal also needs someone to clean up after. */
  cleanUp: boolean;
}

/** Until an adult changes it: cooking is a chore, cleaning up isn't a separate one. */
export const DEFAULT_MEAL_CHORES: MealChoreSettings = { cook: true, cleanUp: false };

export const mealChoreSettingsSchema = z.object({ cook: z.boolean(), cleanUp: z.boolean() });

const SLOT_WORD = { breakfast: "breakfast", lunch: "lunch", dinner: "dinner" } as const;

/** "Cook dinner: Tacos", "Clean up after dinner: Tacos". */
export function mealChoreTitle(role: MealChoreRole, slot: keyof typeof SLOT_WORD, mealTitle: string): string {
  return role === "cook" ? `Cook ${SLOT_WORD[slot]}: ${mealTitle}` : `Clean up after ${SLOT_WORD[slot]}: ${mealTitle}`;
}
