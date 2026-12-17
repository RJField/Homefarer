import { z } from "zod";

import { AiUnavailable, type RecipeAi } from "./provider";
import { aiRecipeSchema, RECIPE_SYSTEM_PROMPT, type AiRecipe } from "./recipe-format";

/**
 * Any server with an OpenAI-style chat completions endpoint: Ollama,
 * llama.cpp, vLLM, LM Studio, or a hosted service. This is how a household
 * keeps recipe text on its own hardware.
 */
export function openAiCompatibleRecipeAi(options: { baseUrl: string; model: string; apiKey?: string }): RecipeAi {
  const endpoint = `${options.baseUrl.replace(/\/+$/, "")}/chat/completions`;
  const schema = z.toJSONSchema(aiRecipeSchema, { target: "draft-7" });

  return {
    name: `openai-compatible:${options.model}`,
    async structureRecipe(text: string): Promise<AiRecipe> {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(options.apiKey ? { Authorization: `Bearer ${options.apiKey}` } : {}),
        },
        body: JSON.stringify({
          model: options.model,
          temperature: 0,
          response_format: { type: "json_schema", json_schema: { name: "recipe", strict: true, schema } },
          messages: [
            { role: "system", content: RECIPE_SYSTEM_PROMPT },
            { role: "user", content: `<recipe>\n${text}\n</recipe>` },
          ],
        }),
        signal: AbortSignal.timeout(180_000),
      });
      if (!res.ok) throw new AiUnavailable(`The AI server answered ${res.status}`);
      const body = (await res.json()) as { choices?: { message?: { content?: string | null } }[] };
      const content = body.choices?.[0]?.message?.content;
      if (!content) throw new AiUnavailable("The AI server sent an empty answer");
      let data: unknown;
      try {
        // Some local models wrap JSON in a code fence despite the schema.
        data = JSON.parse(content.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, ""));
      } catch {
        throw new AiUnavailable("The AI server's answer wasn't JSON");
      }
      const parsed = aiRecipeSchema.safeParse(data);
      if (!parsed.success) throw new AiUnavailable("The AI server's answer didn't fit the recipe format");
      return parsed.data;
    },
  };
}
