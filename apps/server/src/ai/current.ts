import { env } from "../env";
import { recipeAiFromEnv } from "./index";
import type { RecipeAi } from "./provider";

let current: RecipeAi | null = recipeAiFromEnv(env);

/** The recipe AI in use, or null when AI is off. */
export function recipeAi(): RecipeAi | null {
  return current;
}

/** Swaps the AI, for tests. */
export function setRecipeAi(ai: RecipeAi | null): void {
  current = ai;
}
