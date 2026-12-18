import { z } from "zod";

import { ingredientKey } from "./ingredients";
import { addAmounts, convert, UNITS, type Amount, type Unit } from "./units";

/**
 * The pantry: what the household has at home. Plain rules, never AI, so the
 * grocery list never leaves something off on a guess.
 *
 * A pantry line can say how much there is ("500 g rice") or not ("salt").
 * Without an amount it counts as enough for any recipe: nobody weighs the salt.
 */

export interface PantryLine {
  name: string;
  quantity: number | null;
  unit: string | null;
  /** False for a staple that ran out: it stays on the pantry so it gets bought again. */
  inStock: boolean;
}

/** Words that say how an ingredient is cut or counted, not what it is: "minced garlic" is garlic. */
const PREP_WORDS = new Set([
  "chopped", "diced", "minced", "sliced", "grated", "crushed", "peeled", "halved", "quartered", "cubed", "shredded",
  "finely", "roughly", "thinly", "freshly", "softened", "melted", "beaten", "cold", "warm", "room", "temperature",
  "clove", "can", "tin", "slice", "pinch", "bunch", "sprig", "stalk", "head", "handful", "packet", "jar", "sheet",
  "stick", "dash", "leaf", "strip", "of", "and", "or",
]);

/**
 * The name a pantry line and a recipe ingredient are matched by: the
 * ingredient key, with cutting and counting words left out and punctuation
 * gone. "2 cloves of garlic, minced" and "Garlic" both give "garlic". Words
 * that change what a thing is stay, so "coconut milk" is not "milk".
 */
export function pantryKey(name: string): string {
  const base = ingredientKey(name.replace(/[(),.;:!?*"]/g, " ").replace(/\s+/g, " "));
  const words = base.split(" ").filter(Boolean);
  const kept = words.filter((w) => !PREP_WORDS.has(w));
  return (kept.length > 0 ? kept : words).join(" ");
}

function amountOf(quantity: number | null, unit: string | null): Amount | null {
  if (quantity === null) return null;
  if (unit && unit in UNITS) return { quantity, unit: unit as Unit };
  // "3 eggs": a count with no unit.
  return unit ? null : { quantity, unit: "piece" };
}

export type PantryCover = "all" | "some" | "none";

export interface PantryMatch<T extends PantryLine> {
  cover: PantryCover;
  /** The pantry line it matched, in stock or not. */
  line: T | null;
}

/**
 * Whether the pantry has enough of one ingredient. "all" when there's no
 * amount to compare on either side, or the pantry has at least as much;
 * "some" when there's less than the recipe needs, or the amounts can't be
 * compared (300 g of onion against 2 onions); "none" when it isn't there or ran out.
 */
export function pantryCovers<T extends PantryLine>(
  pantry: readonly T[],
  need: { name: string; quantity: number | null; unit: string | null },
): PantryMatch<T> {
  const key = pantryKey(need.name);
  const line = pantry.find((p) => pantryKey(p.name) === key) ?? null;
  if (!line || !line.inStock) return { cover: "none", line };
  const have = amountOf(line.quantity, line.unit);
  const wanted = amountOf(need.quantity, need.unit);
  if (!have || !wanted) return { cover: "all", line };
  const same = convert(wanted, have.unit);
  if (!same) return { cover: "some", line };
  return { cover: have.quantity + 1e-9 >= same.quantity ? "all" : "some", line };
}

export interface PantryRecipeFit {
  /** Ingredients the pantry has enough of, by position. */
  have: number[];
  /** Ingredients the pantry has a little of. */
  some: number[];
  total: number;
}

/** How much of a recipe the pantry covers, ingredient by ingredient. Amounts are the recipe's own, for its own servings. */
export function pantryFit(
  pantry: readonly PantryLine[],
  ingredients: readonly { name: string; quantity?: number | null; unit?: string | null }[],
): PantryRecipeFit {
  const have: number[] = [];
  const some: number[] = [];
  ingredients.forEach((ing, i) => {
    const { cover } = pantryCovers(pantry, { name: ing.name, quantity: ing.quantity ?? null, unit: ing.unit ?? null });
    if (cover === "all") have.push(i);
    else if (cover === "some") some.push(i);
  });
  return { have, some, total: ingredients.length };
}

export interface CookFromPantry<T> {
  recipe: T;
  /** Ingredient names the pantry has. */
  have: string[];
  /** Ingredient names still to buy. */
  missing: string[];
  /** Names of things to use soon that this recipe uses up. */
  usesSoon: string[];
}

/**
 * Recipes ranked by how little they need from the shop: those that use up
 * things that go off soon first, then fewest things missing, then the larger
 * share already at home. Recipes with nothing from the pantry are left out.
 */
export function cookFromPantry<T extends { ingredients: string[] }>(
  recipes: readonly T[],
  pantry: readonly PantryLine[],
  soon: readonly string[] = [],
): CookFromPantry<T>[] {
  const soonKeys = new Set(soon.map(pantryKey));
  const ranked = recipes.flatMap((recipe) => {
    const have: string[] = [];
    const missing: string[] = [];
    const usesSoon: string[] = [];
    const seen = new Set<string>();
    for (const name of recipe.ingredients) {
      const key = pantryKey(name);
      if (seen.has(key)) continue;
      seen.add(key);
      if (pantryCovers(pantry, { name, quantity: null, unit: null }).cover === "none") missing.push(name);
      else {
        have.push(name);
        if (soonKeys.has(key)) usesSoon.push(name);
      }
    }
    return have.length > 0 ? [{ recipe, have, missing, usesSoon }] : [];
  });
  return ranked.sort(
    (a, b) =>
      b.usesSoon.length - a.usesSoon.length ||
      a.missing.length - b.missing.length ||
      b.have.length / (b.have.length + b.missing.length) - a.have.length / (a.have.length + a.missing.length),
  );
}

/**
 * Puts more of something into the pantry: 500 g rice + 1 kg rice = 1.5 kg.
 * When either side has no amount, or they can't be added (2 onions and
 * 300 g), the newer amount wins, since that's what was just counted.
 */
export function stockAmount(
  before: { quantity: number | null; unit: string | null; inStock: boolean } | null,
  added: { quantity: number | null; unit: string | null },
): { quantity: number | null; unit: string | null } {
  const now = amountOf(added.quantity, added.unit);
  const was = before?.inStock ? amountOf(before.quantity, before.unit) : null;
  const sum = now && was ? addAmounts(was, now) : null;
  if (!sum) return { quantity: added.quantity, unit: added.unit };
  // "3 eggs" and "6 eggs" have no unit; keep it that way.
  return { quantity: sum.quantity, unit: sum.unit === "piece" ? (added.unit ?? before!.unit) : sum.unit };
}

/** Days from `today` to a use-by day: negative when past, 0 for today. */
export function daysLeft(useBy: string, today: string): number {
  return Math.round((Date.parse(`${useBy}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
}

/** Things to use within this many days show on Home. */
export const USE_SOON_DAYS = 3;

/** "Use today", "Use by tomorrow", "Use in 3 days", "2 days past". */
export function useByLabel(useBy: string, today: string): string {
  const d = daysLeft(useBy, today);
  if (d < -1) return `${-d} days past`;
  if (d === -1) return "A day past";
  if (d === 0) return "Use today";
  if (d === 1) return "Use by tomorrow";
  return `Use in ${d} days`;
}

export const pantryItemSchema = z.object({
  name: z.string().trim().min(1).max(200),
  quantity: z.number().positive().max(1_000_000).nullable().default(null),
  unit: z.string().trim().max(20).nullable().default(null),
  /** Always kept at home: when it runs out it goes on the grocery list. */
  staple: z.boolean().default(false),
  useBy: z.iso.date().nullable().default(null),
});
export type PantryItemInput = z.input<typeof pantryItemSchema>;

export const updatePantryItemSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    quantity: z.number().positive().max(1_000_000).nullable(),
    unit: z.string().trim().max(20).nullable(),
    staple: z.boolean(),
    useBy: z.iso.date().nullable(),
    inStock: z.boolean(),
  })
  .partial();
export type UpdatePantryItem = z.infer<typeof updatePantryItemSchema>;

export const putAwaySchema = z.object({
  /** Ticked list items to move into the pantry. They leave their lists. */
  itemIds: z.array(z.uuid()).min(1).max(300),
});
