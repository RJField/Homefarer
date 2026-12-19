import { z } from "zod";

import type { Ai } from "./provider";

export const aiStapleSortSchema = z.object({
  staple: z.array(z.string()),
  notStaple: z.array(z.string()),
});

export const STAPLE_SORT_SYSTEM_PROMPT = `You help a family recipe app learn which ingredients a household always keeps at home ("staples"), so planned meals can leave them off the grocery list.

You get a list of ingredient names from a recipe, one per line, in any language. Sort them into two lists in the given JSON schema, copying each name exactly as given:
- staple: shelf-stable pantry basics most home cooks keep stocked and rarely buy for one recipe: salt, pepper and other dried spices, cooking oils, vinegar, flour, sugar, baking powder, rice, dried pasta, stock cubes, soy sauce and similar sauces and condiments.
- notStaple: things usually bought for a recipe: fresh meat, fish, fresh vegetables, fresh herbs, fruit, cream, most cheeses, and anything specialised or expensive.

Leave a name out of both lists when you aren't confident: the household will decide those itself. Never add names that aren't in the list.`;

/**
 * Asks the AI which of these ingredient names are likely staples and which
 * aren't. Only the names are sent. Names it isn't sure about are in neither
 * list. The answers only pre-fill the sheet a person confirms.
 */
export async function aiStapleSort(ai: Ai, names: string[]): Promise<{ staple: Set<string>; notStaple: Set<string> }> {
  const answer = await ai.structured({ system: STAPLE_SORT_SYSTEM_PROMPT, text: names.join("\n"), schema: aiStapleSortSchema });
  const given = new Set(names);
  const staple = new Set(answer.staple.filter((n) => given.has(n)));
  // A name in both lists isn't a confident answer.
  const notStaple = new Set(answer.notStaple.filter((n) => given.has(n) && !staple.has(n)));
  for (const n of answer.notStaple) staple.delete(n);
  return { staple, notStaple };
}
