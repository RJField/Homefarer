import type { Env } from "../env";
import { anthropicAi } from "./anthropic";
import { openAiCompatibleAi } from "./openai-compatible";
import type { Ai } from "./provider";

export { aiFailure, AiNoImages, AiUnavailable, MAX_RECIPE_TEXT, type Ai, type AiImage } from "./provider";

/** The AI this instance is set up with, or null when AI is off (the default). */
export function aiFromEnv(env: Pick<Env, "AI_PROVIDER" | "AI_BASE_URL" | "AI_API_KEY" | "AI_MODEL">): Ai | null {
  switch (env.AI_PROVIDER) {
    case "anthropic":
      // AI_BASE_URL is for your own model server. Left over from trying one (such as
      // Ollama), it would send every Claude request there, so it's ignored here.
      // A proxy in front of the Anthropic API can still be set with ANTHROPIC_BASE_URL.
      if (env.AI_BASE_URL) {
        console.warn(`AI_PROVIDER=anthropic: ignoring AI_BASE_URL (${env.AI_BASE_URL}), which is only for AI_PROVIDER=openai-compatible.`);
      }
      // Likewise a local model's name ("qwen3:8b"): Claude models are all named claude-...
      if (env.AI_MODEL && !env.AI_MODEL.startsWith("claude-")) {
        console.warn(`AI_PROVIDER=anthropic: ignoring AI_MODEL=${env.AI_MODEL}, which isn't a Claude model; using claude-opus-5-5.`);
      }
      return anthropicAi({ model: env.AI_MODEL?.startsWith("claude-") ? env.AI_MODEL : "claude-opus-5-5", apiKey: env.AI_API_KEY });
    case "openai-compatible":
      if (!env.AI_BASE_URL || !env.AI_MODEL) throw new Error("AI_PROVIDER=openai-compatible needs AI_BASE_URL and AI_MODEL");
      return openAiCompatibleAi({ baseUrl: env.AI_BASE_URL, model: env.AI_MODEL, apiKey: env.AI_API_KEY });
    default:
      return null;
  }
}
