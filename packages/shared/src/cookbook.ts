import { z } from "zod";

import { normalizeTag } from "./tag-suggestions";

/**
 * The cookbook: the household's recipes bound into one PDF, with a cover,
 * a contents page and chapters. This file holds what the app and the server
 * both need to agree on: the choices (cover, colors, chapters), the request,
 * and the rules that sort recipes into chapters, so the app can show the
 * chapters before anything is made.
 */

// ---------------------------------------------------------------------------
// Covers and colors

/** The cover designs. Each is a room-like scene; the household is drawn into all but "wreath". */
export const COOKBOOK_COVERS = ["stove", "table", "portrait", "wreath"] as const;
export type CookbookCover = (typeof COOKBOOK_COVERS)[number];

export const COOKBOOK_COVER_INFO: Record<CookbookCover, { label: string; description: string }> = {
  stove: { label: "At the stove", description: "The kitchen under its lamp, with whoever's cooking tonight and a helper or two." },
  table: { label: "Round the table", description: "Everyone in the household behind one long table, pets underneath." },
  portrait: { label: "Family portrait", description: "Everyone in a framed picture on the kitchen wall, with their names below." },
  wreath: { label: "Ingredient wreath", description: "No people: a ring of the book's own ingredients, the family signs the back." },
};

/** Cover colors, taken from the app's painted rooms. */
export const COOKBOOK_PALETTES = ["field", "sage", "lantern", "clay", "night"] as const;
export type CookbookPaletteName = (typeof COOKBOOK_PALETTES)[number];

export interface CookbookPalette {
  label: string;
  /** The wall, top to bottom. */
  wallTop: string;
  wallBottom: string;
  /** The lamp's glow on the wall. */
  glow: string;
  glowStrength: number;
  floor: string;
  floorEdge: string;
  /** Titles on the wall. */
  ink: string;
  /** Small text on the wall. */
  softInk: string;
  /** Chapter numbers and rules on white pages. */
  accent: string;
  /** Wood, for the table, shelves and frames. */
  wood: string;
  woodDark: string;
  /** A soft outline round each figure, so they stand off the wall. */
  outline: string;
  dark: boolean;
}

export const COOKBOOK_PALETTE_INFO: Record<CookbookPaletteName, CookbookPalette> = {
  // Field's kitchen, by day.
  field: {
    label: "Field kitchen",
    wallTop: "#E9C9A0", wallBottom: "#F6E7CC", glow: "#FFF6E2", glowStrength: 0.55,
    floor: "#B98D60", floorEdge: "#A47A50",
    ink: "#3A2613", softInk: "#7A5530", accent: "#974A22",
    wood: "#B98D60", woodDark: "#8C6640", outline: "#F6E7CC", dark: false,
  },
  // Field's pantry: cool sage.
  sage: {
    label: "Sage pantry",
    wallTop: "#B7CBCA", wallBottom: "#E0E8E8", glow: "#F4F7F7", glowStrength: 0.6,
    floor: "#6E8F8A", floorEdge: "#5B7A75",
    ink: "#123B38", softInk: "#3F6662", accent: "#1F5E5A",
    wood: "#B08A63", woodDark: "#866545", outline: "#E0E8E8", dark: false,
  },
  // Lantern's kitchen: apricot and lamplight.
  lantern: {
    label: "Lantern",
    wallTop: "#F59A6A", wallBottom: "#FFD29C", glow: "#FFF1C2", glowStrength: 0.65,
    floor: "#C9663C", floorEdge: "#AE5530",
    ink: "#3B1408", softInk: "#7E3512", accent: "#C2512A",
    wood: "#9A5A36", woodDark: "#743F22", outline: "#FFD29C", dark: false,
  },
  // Ink & Clay's kitchen after dark.
  clay: {
    label: "Clay, after dark",
    wallTop: "#221314", wallBottom: "#48282C", glow: "#F08591", glowStrength: 0.32,
    floor: "#160C0D", floorEdge: "#0E0708",
    ink: "#FBE9E6", softInk: "#E7A9A9", accent: "#B4473A",
    wood: "#7A4A3C", woodDark: "#5A342A", outline: "#48282C", dark: true,
  },
  // Lantern's living room at night: indigo and starlight.
  night: {
    label: "Night",
    wallTop: "#0F1640", wallBottom: "#26387E", glow: "#7FA8FF", glowStrength: 0.34,
    floor: "#0A0F2E", floorEdge: "#060A20",
    ink: "#F4F6FF", softInk: "#AFC2FF", accent: "#3B55B8",
    wood: "#6B5A8A", woodDark: "#4D4068", outline: "#26387E", dark: true,
  },
};

// ---------------------------------------------------------------------------
// Chapters

/**
 * How the recipes are split into chapters:
 * - none: one run of recipes, A to Z
 * - meal: by kind of dish (breakfast, soups and salads, mains, ...), from tags and titles
 * - tags: by the household's own tags, the biggest first
 * - custom: chapters the person laid out, or the AI suggested and they kept
 */
export const CHAPTER_MODES = ["none", "meal", "tags", "custom"] as const;
export type ChapterMode = (typeof CHAPTER_MODES)[number];

export interface ChapterPlan {
  title: string;
  recipeIds: string[];
}

/** What the chapter rules look at. The app's recipe list carries all of it. */
export interface ChapterRecipe {
  id: string;
  title: string;
  tags: string[];
  ingredients?: string[];
}

export const MAX_CHAPTERS = 12;
export const MAX_COOKBOOK_RECIPES = 500;
/** The title chapters get when nothing else fits. */
export const LEFTOVER_CHAPTER = "Everything else";

interface Course {
  title: string;
  /** Whole words in a tag or the title, with an optional plural. */
  words: string[];
}

/** Kinds of dish, in the order they'd come in a cookbook. Mains is what's left over. */
const COURSES: Course[] = [
  {
    title: "Breakfast & brunch",
    words: ["breakfast", "brunch", "pancake", "waffle", "porridge", "oats", "overnight oats", "granola", "omelette", "omelet", "frittata", "french toast", "shakshuka", "muesli", "eggs benedict", "crepe"],
  },
  {
    title: "Small plates & snacks",
    words: ["starter", "appetizer", "appetiser", "snack", "dip", "hummus", "houmous", "bruschetta", "tapas", "canape", "finger food", "nibble", "party food", "guacamole", "spring roll", "dumpling"],
  },
  {
    title: "Soups & salads",
    words: ["soup", "salad", "broth", "chowder", "gazpacho", "bisque", "minestrone", "ramen", "pho", "slaw", "coleslaw"],
  },
  {
    title: "Mains",
    words: ["main", "dinner", "supper", "lunch", "curry", "stew", "pasta", "risotto", "pie", "casserole", "roast", "stir fry", "stir-fry", "tray bake", "traybake", "burger", "taco", "lasagne", "lasagna", "chili", "chilli"],
  },
  {
    title: "On the side",
    words: ["side", "sides", "side dish", "roast potato", "mash", "gratin", "rice", "flatbread", "greens"],
  },
  {
    title: "Baking & desserts",
    words: ["dessert", "pudding", "baking", "bake", "cake", "cupcake", "cookie", "biscuit", "brownie", "blondie", "tart", "crumble", "cheesecake", "ice cream", "sorbet", "muffin", "scone", "bread", "loaf", "pastry", "sweet", "mousse", "trifle", "fudge", "cinnamon roll"],
  },
  {
    title: "Sauces, jars & basics",
    words: ["sauce", "dressing", "stock", "pesto", "jam", "chutney", "pickle", "condiment", "marinade", "gravy", "spice mix", "vinaigrette", "relish", "dough", "basic"],
  },
  {
    title: "Drinks",
    words: ["drink", "smoothie", "cocktail", "mocktail", "lemonade", "juice", "shake", "milkshake", "punch", "hot chocolate", "chai", "tea", "coffee"],
  },
];

const MAINS = COURSES.findIndex((c) => c.title === "Mains");

function wordPattern(words: string[]): RegExp {
  const escaped = words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/[ -]/g, "[ -]?"));
  return new RegExp(`\\b(?:${escaped.join("|")})(?:e?s)?\\b`, "i");
}
const COURSE_PATTERNS = COURSES.map((c) => wordPattern(c.words));

/**
 * The kind of dish a recipe is, as an index into COURSES. Its tags decide
 * first (the family's own word wins), then its title; a "pie" or a "bake"
 * that is also tagged "dessert" goes to desserts. Anything unclear is a main.
 */
function courseOf(r: ChapterRecipe): number {
  const tags = r.tags.map(normalizeTag);
  // A tag naming a course outright decides it, mains last so "dinner, dessert" reads as a dessert.
  const byTag = COURSE_PATTERNS.map((p, i) => (i !== MAINS && tags.some((t) => p.test(t)) ? i : -1)).filter((i) => i >= 0);
  if (byTag.length) return byTag[0]!;
  if (tags.some((t) => COURSE_PATTERNS[MAINS]!.test(t))) return MAINS;
  const title = r.title.toLowerCase();
  // In a title the last matching word is usually the dish: "Chocolate pudding pie" is a pie, "Pea soup" a soup.
  let best = -1;
  let at = -1;
  COURSE_PATTERNS.forEach((p, i) => {
    const re = new RegExp(p.source, "gi");
    for (const m of title.matchAll(re)) {
      if (m.index! >= at) {
        at = m.index!;
        best = i;
      }
    }
  });
  return best >= 0 ? best : MAINS;
}

const byTitle = (a: ChapterRecipe, b: ChapterRecipe) => a.title.localeCompare(b.title, undefined, { sensitivity: "base" });

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/**
 * Splits recipes into chapters by the rules. Recipes inside a chapter are A
 * to Z. Chapters with no recipes are left out.
 */
export function autoChapters(recipes: ChapterRecipe[], mode: Exclude<ChapterMode, "custom">): ChapterPlan[] {
  const sorted = [...recipes].sort(byTitle);
  if (sorted.length === 0) return [];
  if (mode === "none") return [{ title: "Recipes", recipeIds: sorted.map((r) => r.id) }];

  if (mode === "meal") {
    const groups = COURSES.map(() => [] as string[]);
    for (const r of sorted) groups[courseOf(r)]!.push(r.id);
    return COURSES.map((c, i) => ({ title: c.title, recipeIds: groups[i]! })).filter((c) => c.recipeIds.length);
  }

  // Tags: the tag that gathers the most recipes not yet in a chapter becomes the next chapter,
  // until every recipe has one or the tags left only fit one recipe each. A tag every recipe has
  // ("family") says nothing and is skipped, unless it's all there is.
  const tagsOf = new Map(sorted.map((r) => [r.id, [...new Set(r.tags.map(normalizeTag).filter(Boolean))]]));
  const everywhere = new Set<string>();
  if (sorted.length > 2) {
    const counts = new Map<string, number>();
    for (const tags of tagsOf.values()) for (const t of tags) counts.set(t, (counts.get(t) ?? 0) + 1);
    for (const [t, n] of counts) if (n === sorted.length) everywhere.add(t);
  }
  const left = new Set(sorted.map((r) => r.id));
  const chapters: ChapterPlan[] = [];
  while (left.size && chapters.length < MAX_CHAPTERS - 1) {
    const counts = new Map<string, number>();
    for (const id of left) for (const t of tagsOf.get(id)!) if (!everywhere.has(t)) counts.set(t, (counts.get(t) ?? 0) + 1);
    // Most recipes first; a tie goes to the tag that comes first A to Z, so the result is stable.
    const [tag, n] = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0] ?? [null, 0];
    if (!tag || (n < 2 && chapters.length > 0)) break;
    const ids = sorted.filter((r) => left.has(r.id) && tagsOf.get(r.id)!.includes(tag)).map((r) => r.id);
    ids.forEach((id) => left.delete(id));
    chapters.push({ title: capitalize(tag), recipeIds: ids });
  }
  if (left.size) {
    chapters.push({ title: chapters.length ? LEFTOVER_CHAPTER : "Recipes", recipeIds: sorted.filter((r) => left.has(r.id)).map((r) => r.id) });
  }
  return chapters;
}

/**
 * Tidies a chapter plan from a person or the AI against the recipes in the
 * book: unknown and repeated recipes go, empty chapters go, and any recipe
 * left out lands in a last chapter so nothing is lost.
 */
export function settleChapters(plan: ChapterPlan[], recipes: ChapterRecipe[]): ChapterPlan[] {
  const known = new Map(recipes.map((r) => [r.id, r]));
  const placed = new Set<string>();
  const chapters: ChapterPlan[] = [];
  for (const c of plan) {
    const ids: string[] = [];
    for (const id of c.recipeIds) {
      if (!known.has(id) || placed.has(id)) continue;
      placed.add(id);
      ids.push(id);
    }
    const title = c.title.trim().slice(0, 60) || `Chapter ${chapters.length + 1}`;
    if (ids.length) chapters.push({ title, recipeIds: ids });
  }
  const rest = recipes.filter((r) => !placed.has(r.id)).sort(byTitle);
  if (rest.length) {
    const same = chapters.find((c) => c.title === LEFTOVER_CHAPTER);
    if (same) same.recipeIds.push(...rest.map((r) => r.id));
    else chapters.push({ title: chapters.length ? LEFTOVER_CHAPTER : "Recipes", recipeIds: rest.map((r) => r.id) });
  }
  return chapters;
}

// ---------------------------------------------------------------------------
// The request

export const chapterPlanSchema = z.object({
  title: z.string().trim().max(60),
  recipeIds: z.array(z.uuid()).max(MAX_COOKBOOK_RECIPES),
});

export const cookbookRequestSchema = z.object({
  /** The recipes to bind. Left out: every recipe the person can see. Ignored with custom chapters, which name their own. */
  ids: z.array(z.uuid()).max(MAX_COOKBOOK_RECIPES).optional(),
  title: z.string().trim().max(80).optional(),
  /** A line under the title, such as "Christmas 2026". */
  subtitle: z.string().trim().max(120).optional(),
  cover: z.enum(COOKBOOK_COVERS).default("stove"),
  palette: z.enum(COOKBOOK_PALETTES).default("field"),
  chapters: z.enum(CHAPTER_MODES).default("meal"),
  /** With chapters "custom": the chapters, in order. */
  plan: z.array(chapterPlanSchema).max(MAX_CHAPTERS * 4).optional(),
  /** Who's drawn on the cover: everyone (the default), or just these people and pets. */
  castIds: z.array(z.string().max(100)).max(50).optional(),
  /**
   * The files a print-on-demand printer asks for, zipped: the inside pages
   * with bleed, and the cover with its spine on one sheet. Otherwise one PDF
   * to read on a screen or print at home.
   */
  print: z.boolean().default(false),
  /** With print: the spine width the printer gave for this paper and page count, in mm. Worked out with Lulu's formula when left out. */
  spineMm: z.number().min(1).max(100).optional(),
});
export type CookbookRequest = z.input<typeof cookbookRequestSchema>;

/** "The Field family cookbook", or "Our cookbook" for someone on their own. */
export function defaultCookbookTitle(householdName: string | null): string {
  if (!householdName) return "Our cookbook";
  const name = householdName.trim();
  // "Field family" -> "The Field family cookbook"; "The Fields" -> "The Fields' cookbook".
  if (/^the\s/i.test(name)) return /s$/i.test(name) ? `${name}' cookbook` : `${name}'s cookbook`;
  return `The ${name} cookbook`;
}
