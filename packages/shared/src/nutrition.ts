import { normalizeFoodText } from "./dietary";
import { singular } from "./ingredients";
import { FOODS, NUTRIENT_KEYS, type Food, type FoodGroup, type Nutrients } from "./nutrition-data";
import { UNITS, type Unit } from "./units";

/**
 * Estimates what's in a recipe from its ingredient list, with the food table
 * in nutrition-data.ts. Plain code, never AI, so it is quick, private and the
 * same on the phone and the server. It's an estimate: it can't tell lean
 * mince from fatty or know how much oil stays in the pan, and it says how
 * much of the recipe it could read.
 */

export interface NutritionIngredient {
  quantity: number | null;
  unit: Unit | null;
  name: string;
}

export interface MatchedIngredient {
  name: string;
  /** The food it was read as, by its first name, or null when it isn't in the table. */
  food: string | null;
  group: FoodGroup | null;
  /** Grams in the whole recipe, or null when the amount couldn't be worked out. */
  grams: number | null;
}

export interface RecipeNutrition {
  /** One serving. */
  perServing: Nutrients;
  /** Grams of each food group in one serving. */
  groups: Partial<Record<FoodGroup, number>>;
  /** Groups of ingredients whose amount couldn't be read: they're in it, but how much isn't known. */
  unweighed: FoodGroup[];
  /** Plant foods, by name: what counts towards "30 plants a week". */
  plants: string[];
  /** Portions of fruit and veg (80 g each, beans and lentils count once) in one serving. */
  vegPortions: number;
  /** How much of the recipe was read: ingredients with a food and an amount, of those that matter. */
  coverage: { read: number; of: number; missing: string[] };
  ingredients: MatchedIngredient[];
}

export const NO_NUTRIENTS: Nutrients = { kcal: 0, protein: 0, carbs: 0, sugar: 0, fat: 0, satFat: 0, fibre: 0, salt: 0 };

/** Groups that count as plants, for plant variety. Herbs and spices count a quarter each. */
export const PLANT_GROUPS: ReadonlySet<FoodGroup> = new Set(["veg", "fruit", "legume", "wholegrain", "nuts-seeds", "plant-protein", "herb-spice", "potato"]);

/** Groups whose names never matter for coverage: a recipe that doesn't weigh its salt is still read. */
const MINOR_GROUPS: ReadonlySet<FoodGroup> = new Set(["herb-spice", "other"]);

// ---- Matching ----------------------------------------------------------------------------

interface Alias {
  words: string[];
  food: Food;
}

const norm = (text: string) => normalizeFoodText(text).split(" ").filter(Boolean).map(singular);

/** Every name in the table, longest first, so "olive oil" wins over "oil" and "sweet potato" over "potato". */
const ALIASES: Alias[] = FOODS.flatMap((food) => food.names.map((n) => ({ words: norm(n), food })))
  .sort((a, b) => b.words.length - a.words.length);

function containsWords(hay: string[], needle: string[]): number {
  outer: for (let i = 0; i + needle.length <= hay.length; i++) {
    for (let j = 0; j < needle.length; j++) if (hay[i + j] !== needle[j]) continue outer;
    return i;
  }
  return -1;
}

/** The food an ingredient name is, or null. "2 cloves garlic, crushed" is garlic. */
export function matchFood(name: string): Food | null {
  const words = norm(name);
  if (!words.length) return null;
  for (const a of ALIASES) if (containsWords(words, a.words) >= 0) return a.food;
  return null;
}

// ---- Amounts -------------------------------------------------------------------------------

/** Words that count things in a recipe ("2 cloves", "1 can"), as grams of one, or "each" for the food's own piece. */
const COUNTERS: Record<string, number | "each"> = {
  clove: "each", zehe: "each", head: "each", can: "each", tin: "each", dose: "each",
  pinch: 0.4, prise: 0.4, msp: 0.4, dash: 1, sprig: 1, leaf: 0.5, slice: 30, scheibe: 30, handful: 30,
  bunch: 30, bund: 30, stalk: 40, sheet: 18, strip: 25, jar: 300, packet: 200, packung: 200, pck: 10, becher: 200,
};

/** Grams of one ingredient in the whole recipe, or null when it can't be told ("salt to taste"). */
export function ingredientGrams(ing: NutritionIngredient, food: Food | null): number | null {
  const words = norm(ing.name);
  const counter = words.find((w) => w in COUNTERS);
  const q = ing.quantity;
  if (q === null || !(q > 0)) {
    // "Salt to taste", "a drizzle of oil": a little, so it counts towards variety but hardly the numbers.
    if (!food) return null;
    if (food.group === "herb-spice" || food.group === "other") return 1;
    if (food.group === "fat-oil") return 5;
    return null;
  }
  if (ing.unit) {
    const def = UNITS[ing.unit];
    if (def.dimension === "mass") return q * def.toBase;
    if (def.dimension === "volume") return q * def.toBase * (food?.density ?? 1);
  }
  // A count: "2 onions", "1 can chickpeas", "3 cloves garlic", "a pinch of salt".
  if (counter) {
    const per = COUNTERS[counter]!;
    if (per === "each") return food?.each ? q * food.each : counter === "can" || counter === "tin" || counter === "dose" ? q * 400 : null;
    if (counter === "bunch" && food && food.group !== "herb-spice") return q * 250;
    return q * per;
  }
  if (food?.each) return q * food.each;
  return null;
}

// ---- Recipes -------------------------------------------------------------------------------

const round1 = (n: number) => Math.round(n * 10) / 10;

export function roundNutrients(n: Nutrients): Nutrients {
  return {
    kcal: Math.round(n.kcal),
    protein: round1(n.protein),
    carbs: round1(n.carbs),
    sugar: round1(n.sugar),
    fat: round1(n.fat),
    satFat: round1(n.satFat),
    fibre: round1(n.fibre),
    salt: Math.round(n.salt * 100) / 100,
  };
}

export function addNutrients(a: Nutrients, b: Nutrients, factor = 1): Nutrients {
  const out = { ...a };
  for (const k of NUTRIENT_KEYS) out[k] += b[k] * factor;
  return out;
}

/** What's in one serving of a recipe. */
export function recipeNutrition(ingredients: NutritionIngredient[], servings: number): RecipeNutrition {
  const serves = Math.max(1, servings || 1);
  let total = { ...NO_NUTRIENTS };
  const groups: Partial<Record<FoodGroup, number>> = {};
  const plants = new Map<string, string>();
  const unweighed = new Set<FoodGroup>();
  const matched: MatchedIngredient[] = [];
  let read = 0;
  let of = 0;
  const missing: string[] = [];

  for (const ing of ingredients) {
    const food = matchFood(ing.name);
    const grams = ingredientGrams(ing, food);
    matched.push({ name: ing.name, food: food?.names[0] ?? null, group: food?.group ?? null, grams: grams === null ? null : Math.round(grams) });
    const minor = food ? MINOR_GROUPS.has(food.group) : false;
    if (!minor) of++;
    if (food && grams !== null) {
      if (!minor) read++;
      total = addNutrients(total, food.per100g, grams / 100);
      groups[food.group] = (groups[food.group] ?? 0) + grams / serves;
    } else if (!minor) {
      missing.push(ing.name);
    }
    if (food && grams === null) unweighed.add(food.group);
    if (food && PLANT_GROUPS.has(food.group)) plants.set(food.names[0]!, food.group);
  }

  const perServing = roundNutrients(addNutrients(NO_NUTRIENTS, total, 1 / serves));
  for (const g of Object.keys(groups) as FoodGroup[]) groups[g] = Math.round(groups[g]!);
  return {
    perServing,
    groups,
    unweighed: [...unweighed].sort(),
    plants: [...plants.keys()].sort(),
    vegPortions: vegPortions(groups),
    coverage: { read, of, missing },
    ingredients: matched,
  };
}

/** Portions of fruit and veg in some grams of each group: 80 g a portion, beans and lentils at most one. */
export function vegPortions(groups: Partial<Record<FoodGroup, number>>): number {
  const produce = (groups.veg ?? 0) + (groups.fruit ?? 0);
  const pulses = Math.min(groups.legume ?? 0, 80);
  return round1((produce + pulses) / 80);
}

/** Points towards "30 plants a week": a plant is one point, a herb or spice a quarter. */
export function plantPoints(plants: Iterable<string>): number {
  let points = 0;
  for (const p of new Set(plants)) {
    const food = matchFood(p);
    points += food?.group === "herb-spice" ? 0.25 : 1;
  }
  return Math.round(points * 4) / 4;
}

/**
 * Food groups a meal has, from its title alone, for meals without a recipe
 * ("Fish and chips", "Pizza night"). No amounts, so no numbers.
 */
export function titleGroups(title: string): FoodGroup[] {
  const words = norm(title);
  const out = new Set<FoodGroup>();
  for (const a of ALIASES) if (containsWords(words, a.words) >= 0) out.add(a.food.group);
  return [...out];
}

/** Read from a title or tags: fried food ("Fried chicken", "Tempura", tagged "fried"). */
const FRIED = ["fried", "fry", "deep fried", "fries", "chips", "tempura", "battered", "schnitzel", "katsu", "pakora", "bhaji", "fritter", "doughnut", "donut", "frittiert"];
export function looksFried(title: string, tags: string[]): boolean {
  const words = norm([title, ...tags].join(" "));
  return FRIED.some((f) => containsWords(words, norm(f)) >= 0) && containsWords(words, norm("stir fry")) < 0;
}

/** Read from a title or tags: a takeaway or a meal out ("Pizza night", "Takeaway", "Eating out at Gran's"). */
const OUT = ["takeaway", "take away", "takeout", "delivery", "eating out", "dinner out", "lunch out", "restaurant", "pizza night", "chippy", "drive thru", "mcdonald", "lieferservice"];
export function looksEatenOut(title: string, tags: string[]): boolean {
  const words = norm([title, ...tags].join(" "));
  return OUT.some((f) => containsWords(words, norm(f)) >= 0);
}
