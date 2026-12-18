import { singular } from "./ingredients";

/** What the recipe search looks through. The list of recipes carries all of it. */
export interface SearchableRecipe {
  title: string;
  tags: string[];
  description?: string | null;
  /** Ingredient names, in recipe order. */
  ingredients?: string[];
}

export type RecipeMatchReason =
  | { kind: "title" }
  | { kind: "ingredient"; names: string[] }
  | { kind: "tag"; tags: string[] }
  | { kind: "description" };

export interface RecipeMatch<T> {
  recipe: T;
  /** Why it matched, the most telling first. */
  reasons: RecipeMatchReason[];
}

/**
 * Lowercase, accents off, punctuation to spaces, each word made singular, so
 * "Crème fraîche" finds "creme fraiche" and "tomatoes" finds "1 tomato".
 * Starts with a space so a search can ask for the start of a word.
 */
function normalize(text: string): string {
  const words = text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map(singular);
  return words.length ? ` ${words.join(" ")}` : "";
}

/** Each search word must start a word in the text; " oil" finds "olive oil" but not "boil". */
const hasWord = (text: string, word: string) => text.includes(` ${word}`);

interface Field {
  kind: "title" | "ingredient" | "tag" | "description";
  original: string;
  text: string;
}

/** How much a phrase match in each place counts when ranking. */
const WEIGHT: Record<Field["kind"], number> = { title: 8, ingredient: 4, tag: 3, description: 1 };

/**
 * Finds the recipes that match a search, and says why each one did. Every
 * word of the search must turn up somewhere in the recipe: its title,
 * ingredients, tags or description. Recipes that match the whole search in
 * one place, or in their title, come first; otherwise the order is kept.
 * An empty search returns every recipe with no reasons.
 */
export function searchRecipes<T extends SearchableRecipe>(recipes: readonly T[], query: string): RecipeMatch<T>[] {
  const phrase = normalize(query).trim();
  if (!phrase) return recipes.map((recipe) => ({ recipe, reasons: [] }));
  const words = phrase.split(" ");

  const scored: { match: RecipeMatch<T>; score: number; index: number }[] = [];
  recipes.forEach((recipe, index) => {
    const fields: Field[] = [
      { kind: "title" as const, original: recipe.title, text: normalize(recipe.title) },
      ...(recipe.ingredients ?? []).map((name) => ({ kind: "ingredient" as const, original: name, text: normalize(name) })),
      ...recipe.tags.map((tag) => ({ kind: "tag" as const, original: tag, text: normalize(tag) })),
      ...(recipe.description ? [{ kind: "description" as const, original: recipe.description, text: normalize(recipe.description) }] : []),
    ];
    if (!words.every((w) => fields.some((f) => hasWord(f.text, w)))) return;

    // Fields holding the whole search are the reasons; if none do, those holding any word of it.
    const whole = fields.filter((f) => hasWord(f.text, phrase));
    const hits = whole.length ? whole : fields.filter((f) => words.some((w) => hasWord(f.text, w)));
    const score = whole.reduce((s, f) => Math.max(s, WEIGHT[f.kind]), 0) * 10 + (hits.some((f) => f.kind === "title") ? 5 : 0);

    const reasons: RecipeMatchReason[] = [];
    if (hits.some((f) => f.kind === "title")) reasons.push({ kind: "title" });
    const names = unique(hits.filter((f) => f.kind === "ingredient").map((f) => f.original));
    if (names.length) reasons.push({ kind: "ingredient", names });
    const tags = unique(hits.filter((f) => f.kind === "tag").map((f) => f.original));
    if (tags.length) reasons.push({ kind: "tag", tags });
    if (hits.some((f) => f.kind === "description")) reasons.push({ kind: "description" });

    scored.push({ match: { recipe, reasons }, score, index });
  });
  return scored.sort((a, b) => b.score - a.score || a.index - b.index).map((s) => s.match);
}

function unique(values: string[]): string[] {
  const seen = new Set<string>();
  return values.filter((v) => {
    const key = v.trim().toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * The reasons as a short line under the recipe, such as "contains olive oil"
 * or "contains olive oil · tagged vegetarian". A title match says nothing:
 * the title is right there.
 */
export function matchReasonLabel(reasons: readonly RecipeMatchReason[]): string | null {
  const parts = reasons.flatMap((r) => {
    switch (r.kind) {
      case "title":
        return [];
      case "ingredient":
        return [`contains ${listOf(r.names.map((n) => n.trim().toLowerCase()))}`];
      case "tag":
        return [`tagged ${listOf(r.tags)}`];
      case "description":
        return ["mentioned in the description"];
    }
  });
  return parts.length ? parts.join(" · ") : null;
}

/** "a", "a and b", "a, b and 2 more". */
function listOf(items: string[]): string {
  if (items.length <= 2) return items.join(" and ");
  return `${items.slice(0, 2).join(", ")} and ${items.length - 2} more`;
}
