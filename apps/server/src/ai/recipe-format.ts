import { buildMiseEnPlace, parseUnit, recipeLanguageName, type RecipeDraft } from "@homefarer/shared";
import { z } from "zod";

import type { Ai } from "./provider";

/**
 * What the model is asked to return. Kept to plain types so that every
 * provider's structured output mode can follow it; the values are checked
 * and cleaned again in `toDraft` before anything reaches the app.
 */
export const aiRecipeSchema = z.object({
  title: z.string(),
  description: z.string().nullable(),
  servings: z.number().nullable(),
  prepMinutes: z.number().nullable(),
  cookMinutes: z.number().nullable(),
  ingredients: z.array(
    z.object({
      quantity: z.number().nullable(),
      unit: z.string().nullable(),
      name: z.string(),
      note: z.string().nullable(),
      group: z.string().nullable(),
    }),
  ),
  prepSteps: z.array(z.string()),
  steps: z.array(z.string()),
  tags: z.array(z.string()),
});
export type AiRecipe = z.infer<typeof aiRecipeSchema>;

export const RECIPE_SYSTEM_PROMPT = `You turn recipes into the house format of a family recipe app.

You get the text of one recipe, from a web page or a PDF. Return it as JSON in the given schema.

The house format is mise en place first:
- prepSteps lists everything to do before any heat goes on: washing, peeling, chopping, grating, zesting, juicing, soaking, measuring out and setting out. One short imperative sentence per step, such as "Finely chop the onion." or "Measure out the stock.".
- Prep that the source does during cooking (for example "while the onions fry, chop the garlic") moves into prepSteps.
- steps are the cooking steps only. They use the prepared ingredients by name ("Add the chopped garlic") and never ask the cook to chop, peel or measure.
- Keep every step the source has. Do not invent ingredients, quantities, times or temperatures.

Ingredients:
- One entry per ingredient. quantity is a number (1/2 becomes 0.5; for a range use the larger number) or null.
- unit is one of g, kg, oz, lb, ml, l, tsp, tbsp, cup, floz, or null for counted things ("3 eggs") and "to taste".
- name is the plain ingredient ("onion", "plain flour"); preparation such as "finely chopped" goes in note.
- group is the heading the ingredient sits under in the source ("For the sauce"), or null.

servings is the number of portions, or null if the source does not say. prepMinutes and cookMinutes are null when not given.
tags are a few lower-case words such as "vegetarian", "pasta", "dessert".
If the text is not a recipe, return an empty title and empty lists.`;

/**
 * What the model is told about language. The prompt and its examples are in
 * English, so without this line models tend to answer in English and quietly
 * translate. With no language chosen, the recipe stays as it came.
 */
export function languageRule(language: string | null | undefined): string {
  const name = recipeLanguageName(language);
  if (!name) {
    return `Language: write the title, description, ingredient names, notes, groups, steps and tags in the same language as the source recipe. Do not translate, even though these instructions and their examples are in English.`;
  }
  return `Language: write the title, description, ingredient names, notes, groups, steps and tags in ${name}. If the source is in another language, translate it into natural ${name}, using the ingredient names a home cook in ${name} would use. Keep quantities as they are and units as the codes above.`;
}

/** The whole system prompt for one import, with the household's language rule. */
export function recipeSystemPrompt(language: string | null | undefined): string {
  return `${RECIPE_SYSTEM_PROMPT}\n\n${languageRule(language)}`;
}

const clip = (s: string, n: number) => s.trim().slice(0, n);
const minutes = (n: number | null) => (n !== null && Number.isFinite(n) && n >= 0 && n <= 10_000 ? Math.round(n) : null);

/**
 * Cleans a model's answer into a draft the app can save. Returns null when the
 * answer holds no recipe. Missing mise en place is filled in by the rules.
 */
export function toDraft(ai: AiRecipe, sourceUrl: string | null, imageUrl: string | null): RecipeDraft | null {
  const title = clip(ai.title, 200);
  const ingredients = ai.ingredients
    .filter((i) => i.name.trim())
    .slice(0, 200)
    .map((i) => ({
      quantity: i.quantity !== null && Number.isFinite(i.quantity) && i.quantity > 0 ? i.quantity : null,
      unit: i.unit ? parseUnit(i.unit) : null,
      name: clip(i.name, 200),
      note: i.note?.trim() ? clip(i.note, 200) : null,
      group: i.group?.trim() ? clip(i.group, 100) : null,
    }));
  const steps = ai.steps.map((s) => clip(s, 4000)).filter(Boolean).slice(0, 200);
  if (!title || (ingredients.length === 0 && steps.length === 0)) return null;
  const prepSteps = ai.prepSteps.map((s) => clip(s, 1000)).filter(Boolean).slice(0, 100);
  return {
    title,
    description: ai.description?.trim() ? clip(ai.description, 2000) : null,
    servings: ai.servings !== null && ai.servings >= 1 && ai.servings <= 100 ? Math.round(ai.servings) : 4,
    prepMinutes: minutes(ai.prepMinutes),
    cookMinutes: minutes(ai.cookMinutes),
    ingredients,
    prepSteps: prepSteps.length > 0 ? prepSteps : buildMiseEnPlace(ingredients),
    steps,
    tags: [...new Set(ai.tags.map((t) => t.trim().toLowerCase()).filter((t) => t && t.length <= 50))].slice(0, 12),
    sourceUrl,
    imageUrl,
  };
}

/**
 * Reads one recipe's text into the house format. Only the recipe text is sent.
 * `language` is the household's recipe language: null keeps the source's own.
 */
export function structureRecipe(ai: Ai, text: string, language: string | null = null): Promise<AiRecipe> {
  return ai.structured({ system: recipeSystemPrompt(language), text: `<recipe>\n${text}\n</recipe>`, schema: aiRecipeSchema });
}
