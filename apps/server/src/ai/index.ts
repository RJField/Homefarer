import type { Env } from "../env";
import { anthropicAi } from "./anthropic";
import { openAiCompatibleAi } from "./openai-compatible";
import type { Ai } from "./provider";

export { AiUnavailable, MAX_RECIPE_TEXT, type Ai } from "./provider";

/** The AI this instance is set up with, or null when AI is off (the default). */
export function aiFromEnv(env: Pick<Env, "AI_PROVIDER" | "AI_BASE_URL" | "AI_API_KEY" | "AI_MODEL">): Ai | null {
  switch (env.AI_PROVIDER) {
    case "anthropic":
      return anthropicAi({ model: env.AI_MODEL ?? "claude-opus-5-5", apiKey: env.AI_API_KEY, baseURL: env.AI_BASE_URL });
    case "openai-compatible":
      if (!env.AI_BASE_URL || !env.AI_MODEL) throw new Error("AI_PROVIDER=openai-compatible needs AI_BASE_URL and AI_MODEL");
      return openAiCompatibleAi({ baseUrl: env.AI_BASE_URL, model: env.AI_MODEL, apiKey: env.AI_API_KEY });
    default:
      return null;
  }
}
