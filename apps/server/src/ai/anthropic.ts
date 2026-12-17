import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";

import { AiUnavailable, type RecipeAi } from "./provider";
import { aiRecipeSchema, RECIPE_SYSTEM_PROMPT, type AiRecipe } from "./recipe-format";

/** Models that take the server-side refusal fallback. */
const FALLBACK_MODELS = new Set(["claude-fable-5-2", "claude-fable-5-1", "claude-opus-5-5", "claude-opus-5", "claude-sonnet-5-5"]);

/** Claude through the Anthropic API. The key comes from ANTHROPIC_API_KEY. */
export function anthropicRecipeAi(options: { model: string; apiKey?: string; baseURL?: string }): RecipeAi {
  const client = new Anthropic({
    apiKey: options.apiKey,
    baseURL: options.baseURL,
    timeout: 120_000,
  });
  const fallback = FALLBACK_MODELS.has(options.model);

  return {
    name: `anthropic:${options.model}`,
    async structureRecipe(text: string): Promise<AiRecipe> {
      const response = await client.beta.messages.parse({
        model: options.model,
        max_tokens: 16000,
        ...(fallback ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
        output_config: { effort: "medium", format: betaZodOutputFormat(aiRecipeSchema) },
        system: RECIPE_SYSTEM_PROMPT,
        messages: [{ role: "user", content: `<recipe>\n${text}\n</recipe>` }],
      });
      if (response.stop_reason === "refusal") throw new AiUnavailable("The model declined this text");
      if (response.stop_reason === "max_tokens") throw new AiUnavailable("The recipe was too long for one answer");
      if (!response.parsed_output) throw new AiUnavailable("The model's answer didn't fit the recipe format");
      return response.parsed_output;
    },
  };
}
