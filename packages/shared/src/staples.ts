import { z } from "zod";

import { ingredientKey } from "./ingredients";
import type { RecipeLanguage } from "./recipe-language";

/**
 * Ingredient categories: what a household says about an ingredient once, so
 * the app treats it that way in every recipe. "staple": things the household
 * always keeps, like salt, olive oil or rice. Planned meals leave staples off
 * the grocery list, and the weekly check-in asks the household to confirm the
 * ones this week's recipes use are stocked. "not_staple": the household was
 * asked and said no, so it isn't asked about that name again.
 *
 * Each name is its own item: no word lists decide that one name covers
 * another. When a recipe is saved, the household is asked about the names it
 * hasn't answered for yet (an AI may pre-fill the answers, but a person
 * always confirms), so nothing is left off a list on a guess.
 */
export const INGREDIENT_CATEGORIES = ["staple", "not_staple"] as const;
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
 * The household's staples, by key. An ingredient is a staple only when its own
 * name is one: "Pepper" doesn't cover "Black pepper". The household says which
 * names are staples once, when a recipe brings them in (see unansweredNames).
 */
function stapleKeys(entries: readonly { key: string; category: IngredientCategory }[]): Set<string> {
  return new Set(entries.filter((e) => e.category === "staple").map((e) => e.key));
}

/** True when two ingredient names are the same thing once read as a key: "Garlic cloves" and "garlic". */
export function sameIngredient(a: string, b: string): boolean {
  return categoryKey(a) === categoryKey(b);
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
  const staples = stapleKeys(entries);
  return ingredients.flatMap((ing, i) => (staples.has(categoryKey(ing.name)) ? [i] : []));
}

/**
 * The ingredients the household hasn't said anything about yet: neither a
 * staple nor ignored. These are what the app asks about when a recipe is
 * saved. One entry per key, named as the recipe first writes it.
 */
export function unansweredNames(
  entries: readonly { key: string }[],
  names: readonly string[],
): { key: string; name: string }[] {
  const answered = new Set(entries.map((e) => e.key));
  const found = new Map<string, string>();
  for (const raw of names) {
    const name = raw.trim();
    const key = categoryKey(name);
    if (!key || answered.has(key) || found.has(key)) continue;
    found.set(key, name.charAt(0).toUpperCase() + name.slice(1));
  }
  return [...found].map(([key, name]) => ({ key, name }));
}

/** Names of the household's staples that these ingredients use, in recipe order, once each. */
export function staplesIn(
  entries: readonly { key: string; name: string; category: IngredientCategory }[],
  names: readonly string[],
): string[] {
  const byKey = new Map(entries.filter((e) => e.category === "staple").map((e) => [e.key, e.name]));
  return [...new Set(names.flatMap((n) => byKey.get(categoryKey(n)) ?? []))];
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
  const staples = new Map(entries.filter((e) => e.category === "staple").map((e) => [e.key, e]));
  const found = new Map<string, WeekStaple>();
  for (const meal of meals) {
    for (const ing of meal.ingredients) {
      const staple = staples.get(categoryKey(ing));
      if (!staple) continue;
      const { key, name } = staple;
      const entry = found.get(key) ?? { key, name, meals: [] };
      if (!entry.meals.includes(meal.title)) entry.meals.push(meal.title);
      found.set(key, entry);
    }
  }
  return [...found.values()];
}

/**
 * The staples a new household starts with, in each recipe language. The lists
 * line up item by item, so a household that changes its recipe language can
 * have the ones it still has swapped for the same items in the new language.
 */
export const BASE_STAPLES: Readonly<Record<RecipeLanguage, readonly string[]>> = {
  en: ["Salt", "Black pepper", "Olive oil", "Vegetable oil", "Butter", "Garlic", "Onions", "Flour", "Sugar", "Rice", "Pasta", "Eggs", "Milk", "Stock cubes", "Soy sauce", "Vinegar", "Tomato paste", "Baking powder"],
  de: ["Salz", "Schwarzer Pfeffer", "Olivenöl", "Pflanzenöl", "Butter", "Knoblauch", "Zwiebeln", "Mehl", "Zucker", "Reis", "Nudeln", "Eier", "Milch", "Brühwürfel", "Sojasauce", "Essig", "Tomatenmark", "Backpulver"],
  fr: ["Sel", "Poivre noir", "Huile d'olive", "Huile végétale", "Beurre", "Ail", "Oignons", "Farine", "Sucre", "Riz", "Pâtes", "Œufs", "Lait", "Cubes de bouillon", "Sauce soja", "Vinaigre", "Concentré de tomate", "Levure chimique"],
  es: ["Sal", "Pimienta negra", "Aceite de oliva", "Aceite vegetal", "Mantequilla", "Ajo", "Cebollas", "Harina", "Azúcar", "Arroz", "Pasta", "Huevos", "Leche", "Pastillas de caldo", "Salsa de soja", "Vinagre", "Concentrado de tomate", "Levadura química"],
  it: ["Sale", "Pepe nero", "Olio d'oliva", "Olio di semi", "Burro", "Aglio", "Cipolle", "Farina", "Zucchero", "Riso", "Pasta", "Uova", "Latte", "Dadi da brodo", "Salsa di soia", "Aceto", "Concentrato di pomodoro", "Lievito per dolci"],
  nl: ["Zout", "Zwarte peper", "Olijfolie", "Plantaardige olie", "Boter", "Knoflook", "Uien", "Bloem", "Suiker", "Rijst", "Pasta", "Eieren", "Melk", "Bouillonblokjes", "Sojasaus", "Azijn", "Tomatenpuree", "Bakpoeder"],
  pt: ["Sal", "Pimenta preta", "Azeite", "Óleo vegetal", "Manteiga", "Alho", "Cebolas", "Farinha", "Açúcar", "Arroz", "Massa", "Ovos", "Leite", "Caldo em cubos", "Molho de soja", "Vinagre", "Concentrado de tomate", "Fermento em pó"],
  pl: ["Sól", "Czarny pieprz", "Oliwa z oliwek", "Olej roślinny", "Masło", "Czosnek", "Cebula", "Mąka", "Cukier", "Ryż", "Makaron", "Jajka", "Mleko", "Kostki rosołowe", "Sos sojowy", "Ocet", "Koncentrat pomidorowy", "Proszek do pieczenia"],
  sv: ["Salt", "Svartpeppar", "Olivolja", "Rapsolja", "Smör", "Vitlök", "Lök", "Vetemjöl", "Socker", "Ris", "Pasta", "Ägg", "Mjölk", "Buljongtärningar", "Sojasås", "Vinäger", "Tomatpuré", "Bakpulver"],
  da: ["Salt", "Sort peber", "Olivenolie", "Rapsolie", "Smør", "Hvidløg", "Løg", "Hvedemel", "Sukker", "Ris", "Pasta", "Æg", "Mælk", "Bouillonterninger", "Sojasovs", "Eddike", "Tomatpuré", "Bagepulver"],
};

/** The base staples for a recipe language; English when the household keeps recipes as they came. */
export function baseStaples(language: string | null | undefined): readonly string[] {
  return BASE_STAPLES[(language ?? "en") as RecipeLanguage] ?? BASE_STAPLES.en;
}

/**
 * The base staples a household has, swapped for the same items in another
 * language: [old key, new name] for each one it still keeps. Staples the
 * household added itself are left alone.
 */
export function translateBaseStaples(
  keys: Iterable<string>,
  from: string | null | undefined,
  to: string | null | undefined,
): [string, string][] {
  const old = baseStaples(from);
  const next = baseStaples(to);
  if (old === next) return [];
  const have = new Set(keys);
  return old.flatMap((name, i) => {
    const key = categoryKey(name);
    return have.has(key) && next[i] && categoryKey(next[i]) !== key ? [[key, next[i]] as [string, string]] : [];
  });
}

export const addIngredientCategorySchema = z.object({
  names: z.array(z.string().trim().min(1).max(80)).min(1).max(50),
  category: z.enum(INGREDIENT_CATEGORIES).default("staple"),
});

export const checkStaplesSchema = z.object({
  /** Keys of the staples running low; empty means all stocked. */
  low: z.array(z.string().trim().min(1).max(80)).max(100),
});

const answerNames = z.array(z.string().trim().min(1).max(80)).max(200).default([]);

/** A person's answers on the "staples in this recipe" sheet: names they keep, and names to stop asking about. */
export const answerStaplesSchema = z
  .object({ staple: answerNames, notStaple: answerNames })
  .refine((a) => a.staple.length + a.notStaple.length > 0, "Answer for one or more ingredients");
