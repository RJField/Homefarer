import { aisleOf } from "./aisles";
import { findDietaryConflicts } from "./dietary";
import { ingredientKey } from "./ingredients";
import { ALL_MEAL_TIMES, mealsToPlan, plansDay, plansMeal, type MealTimes } from "./meal-times";
import { categoryKey } from "./staples";
import { normalizeTag } from "./tag-suggestions";

/**
 * "Diet nuggets": three short, friendly things worth noticing about what the
 * family plans to eat over the next seven days, shown on Home. With AI on the
 * server asks the AI for them; without it, or when it fails, these rules work
 * out simple facts from the same meal data.
 *
 * Only meal data goes in: the meal's title, slot, its recipe's tags and
 * ingredient names. Never who eats it or who planned it.
 */

export interface NuggetMeal {
  day: string;
  slot: "breakfast" | "lunch" | "dinner";
  title: string;
  tags: string[];
  /** Ingredient names, without amounts. Empty for a meal with no recipe ("Pizza night"). */
  ingredients: string[];
}

export interface DietNugget {
  /** One emoji that goes with the nugget. */
  emoji: string;
  text: string;
}

export const NUGGET_COUNT = 3;
export const NUGGET_DAYS = 7;
export const MAX_NUGGET_TEXT = 140;

/**
 * In almost every recipe, so never worth a mention: basics, the onions and
 * garlic a dish starts with, and dried or fresh seasoning. They don't count
 * as fruit and veg either.
 */
const EVERYDAY = new Set(
  [
    "salt", "pepper", "black pepper", "white pepper", "salt and pepper", "oil", "water", "sugar", "flour", "plain flour",
    "all-purpose flour", "cornflour", "cornstarch", "baking powder", "butter", "stock", "cooking spray", "vinegar", "soy sauce",
    "tomato paste", "tomato puree",
    "garlic", "onion", "spring onion", "green onion", "scallion", "shallot", "ginger",
    "herb", "mixed herbs", "parsley", "basil", "coriander", "cilantro", "thyme", "rosemary", "oregano", "bay leaf", "bay leaves",
    "dill", "chives", "mint", "cumin", "paprika", "turmeric", "cinnamon", "nutmeg", "chilli flakes", "chili flakes",
    "chilli powder", "chili powder", "curry powder", "garam masala",
    "salz", "pfeffer", "öl", "wasser", "zucker", "mehl", "knoblauch", "zwiebel", "zwiebeln", "ingwer", "petersilie", "schnittlauch",
  ].map(categoryKey),
);
/** Words that don't make an everyday ingredient special: "red onion", "smoked paprika", "garlic powder". */
const PLAIN_WORDS = new Set([
  "red", "white", "brown", "yellow", "sweet", "smoked", "dried", "fresh", "ground", "whole", "powder", "granule", "italian",
]);

/** True for an ingredient nearly every recipe has, such as salt, olive oil, garlic or onions. */
export function isEverydayIngredient(name: string): boolean {
  const key = categoryKey(name);
  if (EVERYDAY.has(key) || /(^| )(salt|oil|stock|broth|stock cube|bouillon|seasoning)$|(öl|brühe)$/.test(key)) return true;
  const bare = key.split(" ").filter((w) => !PLAIN_WORDS.has(w)).join(" ");
  // A red or sweet pepper is a vegetable, not the pepper next to the salt.
  return bare !== "pepper" && EVERYDAY.has(bare);
}

/** Tags that say when or where a dish goes, which is no theme. */
const PLAIN_TAGS = new Set(["breakfast", "lunch", "dinner", "supper", "main", "mains", "main course", "main dish", "meal", "food", "recipe"]);

const FIBRE_WORDS = [
  "bean", "lentil", "chickpea", "pea", "oat", "porridge", "barley", "quinoa", "bulgur", "brown rice", "wholemeal",
  "whole wheat", "wholewheat", "wholegrain", "whole grain", "rye", "split pea", "edamame", "linse", "kichererbse", "bohne",
];

function hasWord(text: string, words: string[]): boolean {
  const key = ` ${ingredientKey(text)} `;
  return words.some((w) => key.includes(` ${ingredientKey(w)} `));
}

/** A steady, small number from a string, to pick nuggets the same way each time for the same plan. */
export function nuggetHash(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * The meals in a steady order with tidied text, so the same plan always gives
 * the same digest, whatever order the database returned it in.
 */
export function nuggetDigest(meals: NuggetMeal[]): string {
  const tidy = meals
    .map((m) => ({
      day: m.day,
      slot: m.slot,
      title: m.title.trim(),
      tags: [...new Set(m.tags.map(normalizeTag).filter(Boolean))].sort(),
      ingredients: [...new Set(m.ingredients.map((i) => i.trim().toLowerCase()).filter(Boolean))].sort(),
    }))
    .sort((a, b) => (a.day + a.slot + a.title).localeCompare(b.day + b.slot + b.title));
  return JSON.stringify(tidy);
}

function times(n: number): string {
  return n === 1 ? "once" : n === 2 ? "twice" : `${n} times`;
}

function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/**
 * Up to three facts from the rules, picked by `seed` from the ones that fit.
 * Friendly and light: they notice things, they don't score anyone.
 */
export function factNuggets(meals: NuggetMeal[], seed = 0, plan?: { from: string; times: MealTimes }): DietNugget[] {
  if (!meals.length) return [];
  const withRecipe = meals.filter((m) => m.ingredients.length > 0);
  const out: DietNugget[] = [];

  // The ingredient that turns up most, past the everyday ones. Twice in a week is no pattern.
  const byIngredient = new Map<string, { name: string; meals: number }>();
  for (const m of withRecipe) {
    const seen = new Set<string>();
    for (const name of m.ingredients) {
      const key = categoryKey(name);
      if (!key || isEverydayIngredient(name) || seen.has(key)) continue;
      seen.add(key);
      const e = byIngredient.get(key) ?? { name: name.trim().toLowerCase(), meals: 0 };
      e.meals++;
      byIngredient.set(key, e);
    }
  }
  const top = [...byIngredient.values()].sort((a, b) => b.meals - a.meals || a.name.localeCompare(b.name))[0];
  if (top && top.meals >= 3) {
    const emoji = aisleOf(top.name) === "Fruit and veg" ? "🥕" : aisleOf(top.name) === "Dairy and eggs" ? "🧀" : "⭐";
    out.push({ emoji, text: `${top.meals} meals with ${top.name} in them. Someone's a fan!` });
  }

  // How many different fruits and vegetables, not counting onions, garlic and herbs.
  const produce = new Set(
    withRecipe
      .flatMap((m) => m.ingredients)
      .filter((i) => aisleOf(i) === "Fruit and veg" && !isEverydayIngredient(i))
      .map(categoryKey),
  );
  if (produce.size >= 5) out.push({ emoji: "🌈", text: `${produce.size} different fruits and veg in the next 7 days. Very colourful!` });
  else if (withRecipe.length >= 3 && produce.size <= 2) {
    out.push({ emoji: "🥦", text: "Not much fruit and veg so far. Room for a crunchy side?" });
  }

  const has = (m: NuggetMeal, ...keys: string[]) =>
    findDietaryConflicts({ groups: keys.map((key) => ({ key, strict: true })), ingredients: [] }, m.ingredients).length > 0;

  // Meat-free meals and fish, by the same word lists as dietary needs.
  const meatFree = withRecipe.filter((m) => !has(m, "vegetarian"));
  if (meatFree.length >= 1 && meatFree.length < withRecipe.length) {
    out.push({ emoji: "🌱", text: `${plural(meatFree.length, "meal is", "meals are")} meat-free in the next 7 days.` });
  } else if (withRecipe.length >= 2 && meatFree.length === withRecipe.length) {
    out.push({ emoji: "🌱", text: "Every recipe in the next 7 days is meat-free. Veggie power!" });
  }
  const fishy = withRecipe.filter((m) => has(m, "fish", "shellfish"));
  if (fishy.length) out.push({ emoji: "🐟", text: `Fish is on the menu ${times(fishy.length)}.` });

  // Beans, lentils and whole grains.
  const fibre = withRecipe.filter((m) => m.ingredients.some((i) => hasWord(i, FIBRE_WORDS)));
  if (fibre.length) out.push({ emoji: "🫘", text: `Beans, lentils or whole grains in ${plural(fibre.length, "meal")}. Hello, fibre!` });
  else if (withRecipe.length >= 3) out.push({ emoji: "🫘", text: "No beans, lentils or whole grains yet. Where's the fibre hiding?" });

  // The family's favourite tag.
  const tagCounts = new Map<string, number>();
  for (const m of meals) for (const t of new Set(m.tags.map(normalizeTag))) if (t && !PLAIN_TAGS.has(t)) tagCounts.set(t, (tagCounts.get(t) ?? 0) + 1);
  const topTag = [...tagCounts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  if (topTag && topTag[1] >= 2) out.push({ emoji: "🏷️", text: `${topTag[1]} meals are tagged “${topTag[0]}”. A theme is emerging!` });

  // The same meal twice.
  const titles = new Map<string, number>();
  for (const m of meals) titles.set(m.title.trim(), (titles.get(m.title.trim()) ?? 0) + 1);
  const repeat = [...titles].sort((a, b) => b[1] - a[1])[0];
  if (repeat && repeat[1] >= 2) out.push({ emoji: "🔁", text: `${repeat[0]} is on ${times(repeat[1])}. A firm favourite!` });

  // Fillers, so even a thin plan gets three. They only count the meals the
  // household plans, so a family that skips breakfast isn't nagged about it.
  const planned = plan?.times ?? ALL_MEAL_TIMES;
  const from = plan?.from ?? [...meals.map((m) => m.day)].sort()[0]!;
  const days = Array.from({ length: NUGGET_DAYS }, (_, i) => nextDay(from, i));
  const nights = days.filter((d) => plansDay(planned, d)).length;
  const dinners = new Set(meals.filter((m) => m.slot === "dinner" && plansDay(planned, m.day)).map((m) => m.day)).size;
  if (dinners && planned.slots.includes("dinner")) {
    const of = nights === NUGGET_DAYS ? `the next ${NUGGET_DAYS} nights` : `the next ${nights} nights you plan`;
    out.push({ emoji: "🍽️", text: `Dinner is sorted for ${dinners} of ${of}.` });
  }
  if (planned.slots.includes("breakfast")) {
    const breakfasts = meals.filter((m) => m.slot === "breakfast").length;
    if (!breakfasts) out.push({ emoji: "🌅", text: "No breakfasts planned yet. Mornings are a mystery!" });
    else out.push({ emoji: "🥣", text: `${plural(breakfasts, "breakfast")} planned. Good morning!` });
  }
  const slots = new Set(meals.filter((m) => plansMeal(planned, m.day, m.slot)).map((m) => `${m.day} ${m.slot}`)).size;
  out.push({ emoji: "🗓️", text: `${slots} of ${mealsToPlan(planned, days)} meals planned for the next ${NUGGET_DAYS} days.` });

  return pick(out, NUGGET_COUNT, seed);
}

/** `n` of `items` in their original order, chosen by `seed`. */
function pick<T>(items: T[], n: number, seed: number): T[] {
  if (items.length <= n) return items;
  const ranked = items.map((item, i) => ({ item, i, r: nuggetHash(`${seed}:${i}`) }));
  const chosen = new Set(ranked.sort((a, b) => a.r - b.r).slice(0, n).map((x) => x.i));
  return items.filter((_, i) => chosen.has(i));
}

/** The day `n` days after `day`, both YYYY-MM-DD. */
function nextDay(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
