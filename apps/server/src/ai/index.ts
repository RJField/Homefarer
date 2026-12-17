import type { Env } from "../env";
import { anthropicRecipeAi } from "./anthropic";
import { openAiCompatibleRecipeAi } from "./openai-compatible";
import type { RecipeAi } from "./provider";

export { AiUnavailable, MAX_RECIPE_TEXT, type RecipeAi } from "./provider";

/** The AI this instance is set up with, or null when AI is off (the default). */
export function recipeAiFromEnv(env: Pick<Env, "AI_PROVIDER" | "AI_BASE_URL" | "AI_API_KEY" | "AI_MODEL">): RecipeAi | null {
  switch (env.AI_PROVIDER) {
    case "anthropic":
      return anthropicRecipeAi({ model: env.AI_MODEL ?? "claude-opus-5-5", apiKey: env.AI_API_KEY, baseURL: env.AI_BASE_URL });
    case "openai-compatible":
      if (!env.AI_BASE_URL || !env.AI_MODEL) throw new Error("AI_PROVIDER=openai-compatible needs AI_BASE_URL and AI_MODEL");
      return openAiCompatibleRecipeAi({ baseUrl: env.AI_BASE_URL, model: env.AI_MODEL, apiKey: env.AI_API_KEY });
    default:
      return null;
  }
}
