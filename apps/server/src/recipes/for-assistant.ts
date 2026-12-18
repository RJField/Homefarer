import { searchRecipes } from "@homefarer/shared";
import { asc, desc, inArray } from "drizzle-orm";

import { visibleTo } from "../access";
import type { AppEnv } from "../app";
import type { Db } from "../db";
import { recipe, recipeIngredient } from "../db/schema";

type Viewer = AppEnv["Variables"]["viewer"];

/** A recipe as the Home assistant sees it. */
export interface AssistantRecipe {
  /** Short handle shown to the model, such as "r1". Never a database id. */
  ref: string;
  id: string;
  title: string;
  tags: string[];
  minutes: number | null;
  ingredients: string[];
}

/** Most recipes shown to the AI in one turn, so a big collection doesn't swamp it. */
export const MAX_ASSISTANT_RECIPES = 30;
/** Most ingredient names shown for each recipe. */
const MAX_INGREDIENTS = 25;

/** Words that say nothing about which recipe someone means. */
const FILLER = new Set(
  [
    "the", "and", "for", "with", "what", "can", "could", "make", "cook", "have", "got", "any", "some", "our",
    "recipe", "recipes", "something", "tonight", "today", "meal", "meals", "idea", "ideas", "use", "uses", "using",
    "that", "this", "there", "which", "want", "would", "like", "need", "does", "did", "you", "your", "all", "from",
    "about", "into", "just", "how", "find", "show", "search", "look", "anything", "one", "ones",
  ],
);

/**
 * The recipes this person can see, the ones that fit what they're asking
 * about first, for the Home assistant. Only recipes they could open
 * themselves; at most MAX_ASSISTANT_RECIPES.
 */
export async function recipesForAssistant(
  db: Db,
  viewer: Viewer,
  asking: string,
): Promise<{ recipes: AssistantRecipe[]; total: number }> {
  const rows = await db
    .select({
      id: recipe.id, title: recipe.title, tags: recipe.tags, description: recipe.description,
      prepMinutes: recipe.prepMinutes, cookMinutes: recipe.cookMinutes,
    })
    .from(recipe)
    .where(visibleTo(db, viewer, "recipe", recipe))
    .orderBy(desc(recipe.updatedAt));
  if (rows.length === 0) return { recipes: [], total: 0 };
  const names = await db
    .select({ recipeId: recipeIngredient.recipeId, name: recipeIngredient.name })
    .from(recipeIngredient)
    .where(inArray(recipeIngredient.recipeId, rows.map((r) => r.id)))
    .orderBy(asc(recipeIngredient.position));
  const byRecipe = new Map<string, string[]>(rows.map((r) => [r.id, []]));
  for (const n of names) byRecipe.get(n.recipeId)?.push(n.name);
  const all = rows.map((r) => ({ ...r, ingredients: byRecipe.get(r.id) ?? [] }));

  // Each word of the question that finds a recipe counts towards it; the whole question in one place counts most.
  const score = new Map<string, number>();
  const words = asking
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 2 && !FILLER.has(w));
  for (const w of new Set(words)) {
    for (const m of searchRecipes(all, w)) score.set(m.recipe.id, (score.get(m.recipe.id) ?? 0) + 1);
  }
  for (const m of searchRecipes(all, asking)) score.set(m.recipe.id, (score.get(m.recipe.id) ?? 0) + 10);
  const ordered = all
    .map((r, index) => ({ r, index, s: score.get(r.id) ?? 0 }))
    .sort((a, b) => b.s - a.s || a.index - b.index)
    .slice(0, MAX_ASSISTANT_RECIPES);

  return {
    total: all.length,
    recipes: ordered.map(({ r }, i) => ({
      ref: `r${i + 1}`,
      id: r.id,
      title: r.title,
      tags: r.tags,
      minutes: r.prepMinutes !== null || r.cookMinutes !== null ? (r.prepMinutes ?? 0) + (r.cookMinutes ?? 0) : null,
      ingredients: r.ingredients.slice(0, MAX_INGREDIENTS),
    })),
  };
}

/** One line per recipe for the AI: title, time, tags and ingredient names. No ids, no owners. */
export function describeRecipe(r: AssistantRecipe): string {
  return [
    `ref ${r.ref}: ${r.title}`,
    r.minutes !== null ? `${r.minutes} min` : null,
    r.tags.length ? `tags: ${r.tags.join(", ")}` : null,
    r.ingredients.length ? `ingredients: ${r.ingredients.join(", ")}` : null,
  ]
    .filter(Boolean)
    .join(" | ");
}
