import { z } from "zod";

import { ingredientKey } from "./ingredients";

/**
 * Ingredient categories: what a household says about an ingredient once, so
 * the app treats it that way in every recipe. The first is "staple": things
 * the household always keeps, like salt, olive oil or rice. Planned meals
 * leave staples off the grocery list, and the weekly check-in asks the
 * household to confirm the ones this week's recipes use are stocked.
 *
 * Plain rules, never AI, so nothing is left off a list on a guess.
 */
export const INGREDIENT_CATEGORIES = ["staple"] as const;
export type IngredientCategory = (typeof INGREDIENT_CATEGORIES)[number];

/** Words that say how an ingredient is cut or counted, not what it is: "minced garlic" is garlic. */
const PREP_WORDS = new Set([
  "chopped", "diced", "minced", "sliced", "grated", "crushed", "peeled", "halved", "quartered", "cubed", "shredded",
  "finely", "roughly", "thinly", "freshly", "softened", "melted", "beaten", "cold", "warm", "room", "temperature",
  "clove", "can", "tin", "slice", "pinch", "bunch", "sprig", "stalk", "head", "handful", "packet", "jar", "sheet",
  "stick", "dash", "leaf", "strip", "of", "and", "or",
]);

/**
 * The name an ingredient category and a recipe ingredient are matched by: the
 * ingredient key, with cutting and counting words and punctuation left out.
 * "2 cloves of garlic, minced" and "Garlic" both give "garlic". Words that
 * change what a thing is stay, so "coconut milk" is not "milk".
 */
export function categoryKey(name: string): string {
  const base = ingredientKey(name.replace(/[(),.;:!?*"]/g, " ").replace(/\s+/g, " "));
  const words = base.split(" ").filter(Boolean);
  const kept = words.filter((w) => !PREP_WORDS.has(w));
  return (kept.length > 0 ? kept : words).join(" ");
}

/** The household's entry for an ingredient, if it has one. */
export function categoryOf<T extends { key: string }>(entries: readonly T[], ingredientName: string): T | undefined {
  const key = categoryKey(ingredientName);
  return entries.find((e) => e.key === key);
}

/** Indexes of a recipe's ingredients that are staples. */
export function stapleIndexes(
  entries: readonly { key: string; category: IngredientCategory }[],
  ingredients: readonly { name: string }[],
): number[] {
  const staples = new Set(entries.filter((e) => e.category === "staple").map((e) => e.key));
  return ingredients.flatMap((ing, i) => (staples.has(categoryKey(ing.name)) ? [i] : []));
}

export interface WeekStaple {
  key: string;
  name: string;
  /** Titles of this week's meals that use it, in plan order. */
  meals: string[];
}

/**
 * The staples this week's recipes use, each with the meals that need it,
 * in the order they first come up. These are what the check-in asks about.
 */
export function weekStaples(
  entries: readonly { key: string; name: string; category: IngredientCategory }[],
  meals: readonly { title: string; ingredients: readonly string[] }[],
): WeekStaple[] {
  const staples = new Map(entries.filter((e) => e.category === "staple").map((e) => [e.key, e.name]));
  const found = new Map<string, WeekStaple>();
  for (const meal of meals) {
    for (const ing of meal.ingredients) {
      const key = categoryKey(ing);
      const name = staples.get(key);
      if (!name) continue;
      const entry = found.get(key) ?? { key, name, meals: [] };
      if (!entry.meals.includes(meal.title)) entry.meals.push(meal.title);
      found.set(key, entry);
    }
  }
  return [...found.values()];
}

/** Ideas to start a household's staples with, shown until they're added. */
export const COMMON_STAPLES: readonly string[] = [
  "Salt", "Black pepper", "Olive oil", "Vegetable oil", "Butter", "Garlic", "Onions", "Flour", "Sugar", "Rice",
  "Pasta", "Eggs", "Milk", "Stock cubes", "Soy sauce", "Vinegar", "Tomato paste", "Baking powder",
];

export const addIngredientCategorySchema = z.object({
  names: z.array(z.string().trim().min(1).max(80)).min(1).max(50),
  category: z.enum(INGREDIENT_CATEGORIES).default("staple"),
});

export const checkStaplesSchema = z.object({
  /** Keys of the staples running low; empty means all stocked. */
  low: z.array(z.string().trim().min(1).max(80)).max(100),
});
