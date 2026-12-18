import type { Nutrients } from "./nutrition-data";
import { roundNutrients } from "./nutrition";
import type { MealSlot } from "./schemas";

/**
 * Sending planned meals to a phone's health store (Apple Health on iPhone,
 * Health Connect on Android) once they've been eaten, so calorie-tracking apps
 * that read it count them. The numbers are the recipe's nutrition estimate
 * times the servings eaten. Nothing here talks to a server: the phone writes
 * the records itself, and keeps the log the person reviews.
 */

/** The meals a health store knows about. Homefarer plans the first three. */
export const HEALTH_MEAL_KINDS = ["breakfast", "lunch", "dinner", "snack"] as const;
export type HealthMealKind = (typeof HEALTH_MEAL_KINDS)[number];

/** A meal ready to hand to a health store. `nutrients` are for what was eaten, not per serving. */
export interface HealthMeal {
  /** What it was, such as the recipe's title. */
  name: string;
  kind: HealthMealKind;
  /** How many servings were eaten. */
  portions: number;
  start: Date;
  end: Date;
  nutrients: Nutrients;
}

/** When a planned meal is usually eaten, as local hour and minute. The plan has slots, not clock times. */
export const MEAL_CLOCK: Record<MealSlot, [hour: number, minute: number]> = {
  breakfast: [8, 0],
  lunch: [12, 30],
  dinner: [18, 30],
};

/** How long a logged meal lasts. Health Connect needs an end after the start; Apple Health shows it as a span. */
export const MEAL_MINUTES = 30;

/** The meal that fits a time of day, for logging something eaten just now. */
export function mealKindAt(when: Date): HealthMealKind {
  const minutes = when.getHours() * 60 + when.getMinutes();
  if (minutes >= 5 * 60 && minutes < 10 * 60 + 30) return "breakfast";
  if (minutes >= 11 * 60 + 30 && minutes < 14 * 60 + 30) return "lunch";
  if (minutes >= 17 * 60 && minutes < 21 * 60 + 30) return "dinner";
  return "snack";
}

/** The local time a planned meal on `day` (YYYY-MM-DD) is usually eaten. */
export function plannedMealTime(day: string, slot: MealSlot): Date {
  const [y = 1970, m = 1, d = 1] = day.split("-").map(Number);
  const [hour, minute] = MEAL_CLOCK[slot];
  return new Date(y, m - 1, d, hour, minute);
}

/** Servings a person can log: a half up to eight, in halves. */
export function clampPortions(portions: number): number {
  if (!Number.isFinite(portions)) return 1;
  return Math.min(8, Math.max(0.5, Math.round(portions * 2) / 2));
}

/** Builds the meal to log from a per-serving estimate. */
export function healthMeal(input: {
  name: string;
  perServing: Nutrients;
  portions: number;
  kind: HealthMealKind;
  start: Date;
}): HealthMeal {
  const portions = clampPortions(input.portions);
  const scaled = Object.fromEntries(
    Object.entries(input.perServing).map(([k, v]) => [k, v * portions]),
  ) as unknown as Nutrients;
  return {
    name: input.name.trim().slice(0, 120) || "Homefarer meal",
    kind: input.kind,
    portions,
    start: input.start,
    end: new Date(input.start.getTime() + MEAL_MINUTES * 60_000),
    nutrients: roundNutrients(scaled),
  };
}

/** Sodium in milligrams from salt in grams: salt is 2.5 times its sodium by weight. */
export const sodiumMg = (saltGrams: number) => Math.round((saltGrams / 2.5) * 1000);

/**
 * One nutrient as each health store names it. Apple Health stores each as its
 * own sample inside a food entry; Health Connect puts them all on one
 * nutrition record. Sodium is stored, not salt, so salt is converted.
 */
export interface HealthField {
  key: keyof Nutrients;
  /** Apple HealthKit quantity type. */
  healthKit: string;
  /** Field on a Health Connect nutrition record. */
  healthConnect: string;
  /** Unit both stores are given the value in. */
  unit: "kcal" | "g" | "mg";
}

export const HEALTH_FIELDS: readonly HealthField[] = [
  { key: "kcal", healthKit: "HKQuantityTypeIdentifierDietaryEnergyConsumed", healthConnect: "energy", unit: "kcal" },
  { key: "protein", healthKit: "HKQuantityTypeIdentifierDietaryProtein", healthConnect: "protein", unit: "g" },
  { key: "carbs", healthKit: "HKQuantityTypeIdentifierDietaryCarbohydrates", healthConnect: "totalCarbohydrate", unit: "g" },
  { key: "sugar", healthKit: "HKQuantityTypeIdentifierDietarySugar", healthConnect: "sugar", unit: "g" },
  { key: "fat", healthKit: "HKQuantityTypeIdentifierDietaryFatTotal", healthConnect: "totalFat", unit: "g" },
  { key: "satFat", healthKit: "HKQuantityTypeIdentifierDietaryFatSaturated", healthConnect: "saturatedFat", unit: "g" },
  { key: "fibre", healthKit: "HKQuantityTypeIdentifierDietaryFiber", healthConnect: "dietaryFiber", unit: "g" },
  { key: "salt", healthKit: "HKQuantityTypeIdentifierDietarySodium", healthConnect: "sodium", unit: "mg" },
];

/** The value of one field for a meal, in that field's unit. */
export function healthFieldValue(meal: HealthMeal, field: HealthField): number {
  const v = meal.nutrients[field.key];
  return field.key === "salt" ? sodiumMg(v) : v;
}

/** The parts of a planned meal that decide whether it's sent. */
export interface PlannedMealRef {
  id: string;
  day: string;
  slot: MealSlot;
  recipeId: string | null;
}

/**
 * The planned meals to send to the health store now: from a recipe (so there
 * is an estimate), at or after `since` (when sending was turned on), whose
 * usual time has passed, and not already sent or removed by the person.
 * Oldest first.
 */
export function pastMealsToSend<T extends PlannedMealRef>(
  meals: readonly T[],
  opts: { now: Date; since: Date; handled: ReadonlySet<string> },
): T[] {
  return meals
    .filter((m) => m.recipeId && !opts.handled.has(m.id))
    .map((m) => ({ m, at: plannedMealTime(m.day, m.slot) }))
    .filter(({ at }) => at <= opts.now && at >= opts.since)
    .sort((a, b) => a.at.getTime() - b.at.getTime())
    .map(({ m }) => m);
}
