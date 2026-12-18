import { describe, expect, it } from "vitest";

import {
  clampPortions,
  HEALTH_FIELDS,
  healthFieldValue,
  healthMeal,
  mealKindAt,
  pastMealsToSend,
  plannedMealTime,
  sodiumMg,
} from "../src/health-log";
import { NUTRIENT_KEYS, type Nutrients } from "../src/nutrition-data";

const perServing: Nutrients = { kcal: 517, protein: 18.4, carbs: 71.2, sugar: 9.8, fat: 17.6, satFat: 3.1, fibre: 7.4, salt: 1.25 };
const at = (h: number, m = 0) => new Date(2026, 11, 18, h, m);

describe("logging a meal to a health store", () => {
  it("scales the estimate by the portions eaten", () => {
    const meal = healthMeal({ name: "Tomato pasta", perServing, portions: 1.5, kind: "dinner", start: at(19) });
    expect(meal.portions).toBe(1.5);
    expect(meal.nutrients.kcal).toBe(776);
    expect(meal.nutrients.protein).toBe(27.6);
    expect(meal.nutrients.salt).toBe(1.88);
    expect(meal.end.getTime() - meal.start.getTime()).toBe(30 * 60_000);
  });

  it("keeps portions to halves between a half and eight", () => {
    expect(clampPortions(0)).toBe(0.5);
    expect(clampPortions(1.3)).toBe(1.5);
    expect(clampPortions(20)).toBe(8);
    expect(clampPortions(Number.NaN)).toBe(1);
  });

  it("names a blank meal", () => {
    expect(healthMeal({ name: "  ", perServing, portions: 1, kind: "snack", start: at(15) }).name).toBe("Homefarer meal");
  });

  it("maps every nutrient once, with salt stored as sodium", () => {
    expect(HEALTH_FIELDS.map((f) => f.key).sort()).toEqual([...NUTRIENT_KEYS].sort());
    expect(new Set(HEALTH_FIELDS.map((f) => f.healthKit)).size).toBe(HEALTH_FIELDS.length);
    expect(new Set(HEALTH_FIELDS.map((f) => f.healthConnect)).size).toBe(HEALTH_FIELDS.length);
    const meal = healthMeal({ name: "Tomato pasta", perServing, portions: 1, kind: "dinner", start: at(19) });
    const salt = HEALTH_FIELDS.find((f) => f.key === "salt")!;
    expect(salt.unit).toBe("mg");
    expect(healthFieldValue(meal, salt)).toBe(500);
    expect(sodiumMg(2.5)).toBe(1000);
  });

  it("picks the meal for a time of day", () => {
    expect(mealKindAt(at(7, 45))).toBe("breakfast");
    expect(mealKindAt(at(12, 30))).toBe("lunch");
    expect(mealKindAt(at(16))).toBe("snack");
    expect(mealKindAt(at(19, 15))).toBe("dinner");
    expect(mealKindAt(at(23))).toBe("snack");
  });

  it("puts a planned meal at its usual local time", () => {
    const t = plannedMealTime("2026-12-18", "lunch");
    expect([t.getFullYear(), t.getMonth(), t.getDate(), t.getHours(), t.getMinutes()]).toEqual([2026, 11, 18, 12, 30]);
  });

  it("sends past planned meals from recipes once, oldest first", () => {
    const meals = [
      { id: "a", day: "2026-12-18", slot: "dinner" as const, recipeId: "r1" },
      { id: "b", day: "2026-12-18", slot: "lunch" as const, recipeId: "r2" },
      { id: "c", day: "2026-12-18", slot: "breakfast" as const, recipeId: null },
      { id: "d", day: "2026-12-17", slot: "dinner" as const, recipeId: "r3" },
      { id: "e", day: "2026-12-16", slot: "dinner" as const, recipeId: "r4" },
      { id: "f", day: "2026-12-17", slot: "lunch" as const, recipeId: "r5" },
    ];
    const sent = pastMealsToSend(meals, { now: at(13), since: new Date(2026, 11, 17), handled: new Set(["f"]) });
    // Not dinner yet, no recipe for breakfast, the 16th is before sending was on, and f was already handled.
    expect(sent.map((m) => m.id)).toEqual(["d", "b"]);
  });
});
