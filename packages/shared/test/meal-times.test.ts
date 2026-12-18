import { describe, expect, it } from "vitest";

import { factNuggets, type NuggetMeal } from "../src/diet-nuggets";
import {
  ALL_MEAL_TIMES, defaultSlot, mealDaysLabel, mealsToPlan, mealTimesLabel, mealTimesSchema, plansDay, plansMeal, weekDayOf, type MealTimes,
} from "../src/meal-times";

const workdayDinners: MealTimes = { days: [1, 2, 3, 4, 5], slots: ["dinner"] };

describe("which meals a household plans", () => {
  it("plans everything until someone changes it", () => {
    expect(ALL_MEAL_TIMES).toEqual({ days: [1, 2, 3, 4, 5, 6, 7], slots: ["breakfast", "lunch", "dinner"] });
    expect(mealsToPlan(ALL_MEAL_TIMES, ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20"])).toBe(21);
  });

  it("puts days and meals in order, drops repeats, and needs at least one of each", () => {
    expect(mealTimesSchema.parse({ days: [5, 1, 1, 3], slots: ["dinner", "breakfast", "dinner"] })).toEqual({ days: [1, 3, 5], slots: ["breakfast", "dinner"] });
    expect(mealTimesSchema.safeParse({ days: [], slots: ["dinner"] }).success).toBe(false);
    expect(mealTimesSchema.safeParse({ days: [1], slots: [] }).success).toBe(false);
    expect(mealTimesSchema.safeParse({ days: [0, 8], slots: ["dinner"] }).success).toBe(false);
    expect(mealTimesSchema.safeParse({ days: [1], slots: ["brunch"] }).success).toBe(false);
  });

  it("knows the day of the week, Monday 1 to Sunday 7", () => {
    expect(weekDayOf("2026-12-14")).toBe(1); // Monday
    expect(weekDayOf("2026-12-18")).toBe(5); // Friday
    expect(weekDayOf("2026-12-20")).toBe(7); // Sunday
  });

  it("only plans workday dinners when that's what was picked", () => {
    expect(plansDay(workdayDinners, "2026-12-18")).toBe(true);
    expect(plansDay(workdayDinners, "2026-12-19")).toBe(false);
    expect(plansMeal(workdayDinners, "2026-12-18", "dinner")).toBe(true);
    expect(plansMeal(workdayDinners, "2026-12-18", "lunch")).toBe(false);
    expect(mealsToPlan(workdayDinners, ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20"])).toBe(5);
  });

  it("picks dinner first when it's planned, else the last meal that is", () => {
    expect(defaultSlot(ALL_MEAL_TIMES)).toBe("dinner");
    expect(defaultSlot({ days: [1], slots: ["breakfast", "lunch"] })).toBe("lunch");
  });

  it("says what's planned in words", () => {
    expect(mealTimesLabel(ALL_MEAL_TIMES)).toBe("Breakfast, lunch and dinner every day");
    expect(mealTimesLabel(workdayDinners)).toBe("Dinner on workdays");
    expect(mealTimesLabel({ days: [6, 7], slots: ["breakfast", "lunch"] })).toBe("Breakfast and lunch at the weekend");
    expect(mealDaysLabel([1, 3, 5])).toBe("Mon, Wed, Fri");
  });
});

describe("nuggets for a household that only plans some meals", () => {
  const meal = (day: string, title: string, slot: NuggetMeal["slot"] = "dinner"): NuggetMeal => ({ day, slot, title, tags: [], ingredients: [] });
  const meals = [meal("2026-12-14", "Soup"), meal("2026-12-15", "Pasta"), meal("2026-12-16", "Tacos")];
  const all = (times: MealTimes) => [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].flatMap((s) => factNuggets(meals, s, { from: "2026-12-14", times }).map((n) => n.text));

  it("counts only the meals it plans, and never asks about breakfast it doesn't plan", () => {
    const texts = all(workdayDinners);
    expect(texts).toContain("3 of 5 meals planned for the next 7 days.");
    expect(texts).toContain("Dinner is sorted for 3 of the next 5 nights you plan.");
    expect(texts.join(" ")).not.toMatch(/breakfast/i);
  });

  it("counts all 21 when everything is planned", () => {
    expect(all(ALL_MEAL_TIMES)).toContain("3 of 21 meals planned for the next 7 days.");
    expect(all(ALL_MEAL_TIMES)).toContain("No breakfasts planned yet. Mornings are a mystery!");
  });
});
