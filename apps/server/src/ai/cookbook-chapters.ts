import { MAX_CHAPTERS, settleChapters, type ChapterPlan, type ChapterRecipe } from "@homefarer/shared";
import { z } from "zod";

import type { Ai } from "./provider";

export const aiChaptersSchema = z.object({
  chapters: z.array(z.object({ title: z.string(), recipes: z.array(z.number().int()) })),
});

export const CHAPTERS_SYSTEM_PROMPT = `You arrange a family's recipes into the chapters of a printed cookbook.

You get a numbered list of recipes, each with its title, its tags and its main ingredients.
Return JSON in the given schema: the chapters in the order they should appear, each with a short title and the numbers of its recipes.

- Use between 3 and ${MAX_CHAPTERS} chapters, fewer for a small collection. Never a chapter with only one recipe unless the collection is tiny.
- Group the way a good cookbook does: by meal or kind of dish (breakfast, soups, weeknight dinners, baking, ...), or by a theme that clearly fits these recipes (one-pot, for a crowd, summer). Mix the two only when it reads naturally.
- Titles are warm and plain, two to four words, in sentence case, such as "Weeknight dinners" or "Something sweet". No numbers, no emoji.
- Put every recipe in exactly one chapter. Order chapters the way a meal or a day goes: breakfast first, sweet things and drinks last.`;

/** The most a single request sends: titles, tags and a few ingredients each. */
export const MAX_AI_CHAPTER_RECIPES = 300;

/**
 * Asks the AI for chapters. Only recipe titles, tags and a few ingredient
 * names are sent, never who added them. Whatever comes back is checked: every
 * recipe ends up in exactly one chapter.
 */
export async function aiChapters(ai: Ai, recipes: ChapterRecipe[]): Promise<ChapterPlan[]> {
  const list = recipes.slice(0, MAX_AI_CHAPTER_RECIPES);
  const text = [
    "<recipes>",
    ...list.map((r, i) => {
      const tags = r.tags.length ? ` [${r.tags.join(", ")}]` : "";
      const ingredients = r.ingredients?.length ? ` (${r.ingredients.slice(0, 6).join(", ")})` : "";
      return `${i + 1}. ${r.title}${tags}${ingredients}`;
    }),
    "</recipes>",
  ].join("\n");
  const answer = await ai.structured({ system: CHAPTERS_SYSTEM_PROMPT, text, schema: aiChaptersSchema });
  const plan = answer.chapters.slice(0, MAX_CHAPTERS).map((c) => ({
    title: c.title,
    recipeIds: c.recipes.map((n) => list[n - 1]?.id).filter((id): id is string => !!id),
  }));
  return settleChapters(plan, recipes);
}
