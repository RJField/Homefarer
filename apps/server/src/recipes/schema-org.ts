import { buildMiseEnPlace, ovenInPrep, parseIngredientLine, type RecipeDraft } from "@homefarer/shared";

/**
 * Most recipe sites publish the recipe as schema.org data inside the page
 * (for search engines). Reading that is exact and needs no AI.
 */

type Json = string | number | boolean | null | Json[] | { [k: string]: Json };
type Obj = { [k: string]: Json };

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", deg: "°", frac12: "½", frac14: "¼", frac34: "¾" };

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (m, code: string) => {
    if (code[0] === "#") {
      const n = code[1]?.toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[code.toLowerCase()] ?? m;
  });
}

function clean(s: unknown): string {
  if (typeof s !== "string") return "";
  return decodeEntities(s.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}

function isRecipe(o: Obj): boolean {
  const t = o["@type"];
  return t === "Recipe" || (Array.isArray(t) && t.includes("Recipe"));
}

function findRecipe(node: Json): Obj | null {
  if (Array.isArray(node)) {
    for (const n of node) {
      const r = findRecipe(n);
      if (r) return r;
    }
    return null;
  }
  if (node && typeof node === "object") {
    if (isRecipe(node)) return node;
    for (const key of ["@graph", "mainEntity", "itemListElement"]) {
      if (key in node) {
        const r = findRecipe(node[key]!);
        if (r) return r;
      }
    }
  }
  return null;
}

/** "PT1H30M" -> 90. */
export function isoMinutes(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i.exec(value.trim());
  if (!m) return null;
  const minutes = Number(m[1] ?? 0) * 1440 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
  return minutes > 0 ? minutes : null;
}

function servings(value: Json | undefined): number {
  const first = Array.isArray(value) ? value[0] : value;
  const n = typeof first === "number" ? first : parseInt(String(first ?? ""), 10);
  return Number.isFinite(n) && n > 0 && n <= 100 ? n : 4;
}

function steps(value: Json | undefined): string[] {
  if (!value) return [];
  if (typeof value === "string") {
    return clean(value.replace(/<\/(p|li)>|<br\s*\/?>/gi, "\n"))
      .split(/\n|(?<=\.)\s+(?=\d+\.\s)/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  if (Array.isArray(value)) return value.flatMap((v) => steps(v));
  if (typeof value === "object") {
    if ("itemListElement" in value) return steps(value.itemListElement);
    return [clean(value.text ?? value.name)].filter(Boolean);
  }
  return [];
}

function image(value: Json | undefined): string | null {
  const first = Array.isArray(value) ? value[0] : value;
  if (typeof first === "string") return safeUrl(first);
  if (first && typeof first === "object" && !Array.isArray(first)) return safeUrl(first.url);
  return null;
}

function safeUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const u = new URL(value);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

function tags(r: Obj): string[] {
  const out = new Set<string>();
  for (const key of ["recipeCategory", "recipeCuisine", "keywords"]) {
    const v = r[key];
    const parts = Array.isArray(v) ? v : typeof v === "string" ? v.split(",") : [];
    for (const p of parts) {
      const t = clean(p).toLowerCase();
      if (t && t.length <= 50) out.add(t);
    }
  }
  return [...out].slice(0, 12);
}

/** Reads the recipe from a page's HTML, or returns null if the page has none. */
export function recipeFromHtml(html: string, pageUrl: string): RecipeDraft | null {
  const blocks = html.matchAll(/<script[^>]+type=["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi);
  for (const [, body] of blocks) {
    let data: Json;
    try {
      data = JSON.parse(body!.trim());
    } catch {
      continue;
    }
    const r = findRecipe(data);
    if (!r) continue;

    const lines = Array.isArray(r.recipeIngredient) ? r.recipeIngredient.map(clean).filter(Boolean) : [];
    const ingredients = lines.map((line) => ({ ...parseIngredientLine(line), group: null }));
    return {
      title: clean(r.name) || "Untitled recipe",
      description: clean(r.description) || null,
      servings: servings(r.recipeYield),
      prepMinutes: isoMinutes(r.prepTime),
      cookMinutes: isoMinutes(r.cookTime) ?? isoMinutes(r.totalTime),
      ingredients,
      ...ovenInPrep({ prepSteps: buildMiseEnPlace(ingredients), steps: steps(r.recipeInstructions) }),
      tags: tags(r),
      sourceUrl: pageUrl,
      imageUrl: image(r.image),
    };
  }
  return null;
}
