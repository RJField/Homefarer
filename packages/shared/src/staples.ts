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

/**
 * Words that say which kind of a staple it is, not what it is: a household
 * that keeps olive oil has it for "extra virgin olive oil", and one that keeps
 * rice has it for "long grain rice". Only words that never turn one pantry
 * staple into another belong here, so "brown sugar" stays apart from "sugar"
 * and "coconut milk" from "milk".
 */
const VARIETY_WORDS = new Set([
  // oils
  "extra", "virgin", "pure", "pressed", "refined",
  // rice
  "long", "short", "grain", "basmati", "jasmine", "white", "uncooked", "dry", "dried",
  // salt and pepper
  "sea", "kosher", "table", "flaky", "fine", "coarse", "iodized", "iodised", "ground", "cracked",
  // flour and sugar
  "plain", "all", "purpose", "granulated", "caster", "castor", "superfine",
  // dairy and eggs
  "unsalted", "salted", "full", "fat", "low", "reduced", "skimmed", "skim", "semi", "free", "range",
  // general
  "organic", "good", "quality", "best", "regular", "standard", "sodium",
]);

/** The same ingredient spelled differently on either side of the Atlantic, or often misspelt. */
const SPELLINGS: Record<string, string> = {
  chili: "chilli", chile: "chilli", yogurt: "yoghurt", catsup: "ketchup", parmigiano: "parmesan",
  tumeric: "turmeric", worchestershire: "worcestershire", spagetti: "spaghetti", cinammon: "cinnamon",
  cinamon: "cinnamon", oregeno: "oregano", vinager: "vinegar",
};

/**
 * The looser name a staple and a recipe ingredient are compared by: the
 * category key, with hyphens read as spaces, spellings made one, and words
 * that only say which kind of the thing it is left out. "Extra-virgin olive
 * oil" and "Olive oil" both give "olive oil".
 */
export function stapleMatchKey(name: string): string {
  const words = categoryKey(name.replace(/-/g, " ")).split(" ").map((w) => SPELLINGS[w] ?? w);
  const kept = words.filter((w) => !VARIETY_WORDS.has(w) && !PREP_WORDS.has(w));
  return (kept.length > 0 ? kept : words).join(" ");
}

/** True when a and b are one typo apart: one letter added, dropped, changed or two letters swapped. */
function oneTypoApart(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const restA = a.slice(i + 1);
  const restB = b.slice(i + 1);
  if (a.length === b.length) {
    if (restA === restB) return true; // changed
    return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2); // swapped
  }
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1); // added or dropped
}

/**
 * Short staple names that people use for one particular kind: a household
 * that keeps "pepper" means the spice, so it covers black and white pepper.
 * One way only, and only these kinds, so "red pepper" and "bell pepper" stay
 * on the list, and a "Black pepper" staple never covers a recipe's "peppers".
 */
const COVERS: Record<string, readonly string[]> = {
  pepper: ["black pepper", "white pepper", "peppercorn", "black peppercorn", "white peppercorn", "mixed peppercorn"],
};

/**
 * Whether a recipe ingredient is a staple the household keeps. Plain rules:
 * the names match once kinds and spellings are set aside, or, for names long
 * enough that a slip can't make another food (7 letters or more), they are one
 * typo apart, so "olive oli" is olive oil but "pasta" is never "paste".
 */
export function matchesStaple(stapleKey: string, ingredientName: string): boolean {
  const a = stapleMatchKey(stapleKey);
  const b = stapleMatchKey(ingredientName);
  if (a === b || COVERS[a]?.includes(b)) return true;
  return Math.min(a.length, b.length) >= 7 && oneTypoApart(a, b);
}

/** The household's entry for an ingredient, if it has one. */
export function categoryOf<T extends { key: string }>(entries: readonly T[], ingredientName: string): T | undefined {
  const key = categoryKey(ingredientName);
  return entries.find((e) => e.key === key) ?? entries.find((e) => matchesStaple(e.key, ingredientName));
}

/** Indexes of a recipe's ingredients that are staples. */
export function stapleIndexes(
  entries: readonly { key: string; category: IngredientCategory }[],
  ingredients: readonly { name: string }[],
): number[] {
  const staples = entries.filter((e) => e.category === "staple");
  return ingredients.flatMap((ing, i) => (staples.some((e) => matchesStaple(e.key, ing.name)) ? [i] : []));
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
  const staples = entries.filter((e) => e.category === "staple");
  const found = new Map<string, WeekStaple>();
  for (const meal of meals) {
    for (const ing of meal.ingredients) {
      const staple = staples.find((e) => e.key === categoryKey(ing)) ?? staples.find((e) => matchesStaple(e.key, ing));
      if (!staple) continue;
      const { key, name } = staple;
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
