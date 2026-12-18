import { createHash } from "node:crypto";
import { ALL_MEAL_TIMES, factNuggets, NUGGET_COUNT, NUGGET_DAYS, nuggetDigest, nuggetHash, type DietNugget, type MealTimes, type NuggetMeal } from "@homefarer/shared";
import { and, asc, gte, inArray, lte } from "drizzle-orm";

import { visibleTo } from "./access";
import { aiDietNuggets } from "./ai/diet-nuggets";
import { AiUnavailable, type Ai } from "./ai/provider";
import type { AppEnv } from "./app";
import type { Db } from "./db";
import { mealPlanEntry, recipe, recipeIngredient } from "./db/schema";

export interface NuggetsResult {
  nuggets: DietNugget[];
  /** "ai" when the AI wrote them, "facts" when the rules did. */
  source: "ai" | "facts";
  meals: number;
}

/**
 * The planned meals from `from` to `to` that this person can see, as the
 * nuggets need them. Tags and ingredients only come from recipes they can
 * open; for anyone else's private recipe there's just the meal's title.
 */
export async function nuggetMeals(db: Db, viewer: AppEnv["Variables"]["viewer"], from: string, to: string): Promise<NuggetMeal[]> {
  const entries = await db
    .select()
    .from(mealPlanEntry)
    .where(and(visibleTo(db, viewer, "meal_plan", mealPlanEntry), gte(mealPlanEntry.day, from), lte(mealPlanEntry.day, to)))
    .orderBy(asc(mealPlanEntry.day));
  const ids = [...new Set(entries.map((e) => e.recipeId).filter((id): id is string => id !== null))];
  const recipes = ids.length
    ? await db
        .select({ id: recipe.id, tags: recipe.tags })
        .from(recipe)
        .where(and(inArray(recipe.id, ids), visibleTo(db, viewer, "recipe", recipe)))
    : [];
  const ings = recipes.length
    ? await db
        .select({ recipeId: recipeIngredient.recipeId, name: recipeIngredient.name })
        .from(recipeIngredient)
        .where(inArray(recipeIngredient.recipeId, recipes.map((r) => r.id)))
        .orderBy(asc(recipeIngredient.position))
    : [];
  const byRecipe = new Map(recipes.map((r) => [r.id, { tags: r.tags, ingredients: [] as string[] }]));
  for (const i of ings) byRecipe.get(i.recipeId)?.ingredients.push(i.name);
  return entries.map((e) => {
    const r = e.recipeId ? byRecipe.get(e.recipeId) : undefined;
    return { day: e.day, slot: e.slot, title: e.title, tags: r?.tags ?? [], ingredients: r?.ingredients ?? [] };
  });
}

// ---- Cache ------------------------------------------------------------------------------
//
// Kept in memory, by the first day and a hash of the meals, so the AI is asked
// again only when the plan changes or a new day starts. Two people who see the
// same plan share an answer. Nothing here says whose plan it is.

const MAX_ENTRIES = 1000;
/** Bumped when the prompt changes, so old answers aren't reused. */
const PROMPT_VERSION = 3;
/** A refresh within this time gives the last answer, so tapping it fast doesn't call the AI each time. */
const REFRESH_GAP_MS = 15_000;
/** When the AI failed, the facts are kept this long before trying it again. */
const RETRY_AI_MS = 10 * 60_000;

interface Cached extends NuggetsResult {
  at: number;
}
const cache = new Map<string, Cached>();

function remember(key: string, value: Cached) {
  cache.delete(key);
  cache.set(key, value);
  // Map keeps insertion order, so the first key is the oldest.
  while (cache.size > MAX_ENTRIES) cache.delete(cache.keys().next().value!);
}

/** Empties the cache, for tests. */
export function clearNuggetCache() {
  cache.clear();
}

/**
 * Three nuggets about `meals`. With AI on, from the AI, cached per plan;
 * without it, or when it fails, facts from the rules. `fresh` asks for new
 * ones, different from the last. `times` are the meals the household plans,
 * so nothing nags about a meal it never plans.
 */
export async function dietNuggets(
  ai: Ai | null, from: string, meals: NuggetMeal[], fresh = false, times: MealTimes = ALL_MEAL_TIMES,
): Promise<NuggetsResult> {
  const digest = `${nuggetDigest(meals)}\n${JSON.stringify(times)}`;
  const facts = (seed: number): NuggetsResult => ({ nuggets: factNuggets(meals, seed, { from, times }), source: "facts", meals: meals.length });
  if (!meals.length) return { nuggets: [], source: ai ? "ai" : "facts", meals: 0 };
  if (!ai) return facts(fresh ? Date.now() : nuggetHash(digest));

  const key = createHash("sha256").update(`${PROMPT_VERSION}\n${from}\n${digest}`).digest("hex");
  const hit = cache.get(key);
  const now = Date.now();
  if (hit && hit.source === "ai" && (!fresh || now - hit.at < REFRESH_GAP_MS)) return strip(hit);
  if (hit && hit.source === "facts" && !fresh && now - hit.at < RETRY_AI_MS) return strip(hit);

  try {
    const avoid = hit?.source === "ai" ? hit.nuggets.map((n) => n.text) : [];
    const fromAi = await aiDietNuggets(ai, from, NUGGET_DAYS, meals, avoid, times);
    if (!fromAi.length) throw new Error("The AI gave no nuggets");
    // Topped up from the rules if the AI gave fewer than three.
    const extra = factNuggets(meals, nuggetHash(digest), { from, times }).filter((f) => !fromAi.some((n) => n.emoji === f.emoji));
    const result: NuggetsResult = { nuggets: [...fromAi, ...extra].slice(0, NUGGET_COUNT), source: "ai", meals: meals.length };
    remember(key, { ...result, at: now });
    return result;
  } catch (e) {
    if (!(e instanceof AiUnavailable)) console.error(`AI (${ai.name}) failed writing diet nuggets:`, e);
    const result = facts(fresh ? now : nuggetHash(digest));
    remember(key, { ...result, at: now });
    return result;
  }
}

function strip({ at: _at, ...result }: Cached): NuggetsResult {
  return result;
}
