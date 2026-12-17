import { MAX_TAG_SUGGESTIONS, normalizeTag } from "@homefarer/shared";
import { z } from "zod";

import type { Ai } from "./provider";

export const aiTagsSchema = z.object({ tags: z.array(z.string()) });

export const TAGS_SYSTEM_PROMPT = `You suggest tags for a recipe in a family recipe app, so the family can find it again.

You get the recipe's title, ingredients and steps, the tags it already has, and the tags the family already uses.
Return JSON in the given schema with up to ${MAX_TAG_SUGGESTIONS} new tags, best first.

- Tags are short and lower case, one or two words: diet ("vegetarian", "vegan", "gluten-free", "dairy-free"), main ingredient ("chicken", "lentils"), kind of dish ("soup", "pasta", "dessert"), cuisine ("thai"), meal ("breakfast"), method ("slow cooker", "one pot") or occasion ("weeknight", "party").
- Prefer a tag the family already uses over a new word for the same thing.
- Only suggest a diet tag when every ingredient fits it. Judge only by the ingredients given.
- Leave out tags the recipe already has.
- If the text is not a recipe, return an empty list.`;

export interface TagRequest {
  title: string;
  ingredients: string[];
  steps: string[];
  tags: string[];
}

/** Asks the AI for tag ideas. Only the recipe and tag names are sent. */
export async function aiTagSuggestions(ai: Ai, recipe: TagRequest, known: string[]): Promise<string[]> {
  const text = [
    `<recipe>`,
    `Title: ${recipe.title}`,
    ``,
    `Ingredients:`,
    ...recipe.ingredients.map((i) => `- ${i}`),
    ``,
    `Steps:`,
    ...recipe.steps.map((s, n) => `${n + 1}. ${s}`),
    `</recipe>`,
    `<has-tags>${recipe.tags.join(", ")}</has-tags>`,
    `<family-tags>${known.join(", ")}</family-tags>`,
  ].join("\n");
  const answer = await ai.structured({ system: TAGS_SYSTEM_PROMPT, text, schema: aiTagsSchema });
  const have = new Set(recipe.tags.map(normalizeTag));
  return [...new Set(answer.tags.map(normalizeTag))].filter((t) => t && !have.has(t)).slice(0, MAX_TAG_SUGGESTIONS);
}
