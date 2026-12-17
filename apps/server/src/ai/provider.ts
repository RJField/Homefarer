import type { AiRecipe } from "./recipe-format";

/** Something that can read recipe text into the house format. */
export interface RecipeAi {
  /** Shown in logs and in the import response, never secret. */
  readonly name: string;
  /**
   * Structures one recipe. Only the recipe text is sent: no names, ids or
   * anything else about the household.
   */
  structureRecipe(text: string): Promise<AiRecipe>;
}

export class AiUnavailable extends Error {}

/** Longest recipe text sent to a model. Real recipes are far shorter. */
export const MAX_RECIPE_TEXT = 60_000;
