import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";

import { AiUnavailable, chatDeadline, type Ai, type AiImage } from "./provider";

/** Models that take the server-side refusal fallback. */
const FALLBACK_MODELS = new Set(["claude-fable-5-2", "claude-fable-5-1", "claude-opus-5-5", "claude-opus-5", "claude-sonnet-5-5"]);

function imageBlock(image: AiImage) {
  return {
    type: "image" as const,
    source: { type: "base64" as const, media_type: image.mediaType, data: Buffer.from(image.data).toString("base64") },
  };
}

/** Claude through the Anthropic API. The key comes from AI_API_KEY or ANTHROPIC_API_KEY. */
export function anthropicAi(options: { model: string; apiKey?: string; baseURL?: string }): Ai {
  const client = new Anthropic({ apiKey: options.apiKey, baseURL: options.baseURL, timeout: 120_000 });
  const fallback = FALLBACK_MODELS.has(options.model);

  return {
    name: `anthropic:${options.model}`,
    async structured({ system, text, schema, chat, images }) {
      let response;
      try {
        response = await client.beta.messages.parse(
          {
            model: options.model,
            max_tokens: 16000,
            ...(fallback ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
            // A chat reply is short and someone is waiting: low effort answers sooner.
            output_config: { effort: chat ? "low" : "medium", format: betaZodOutputFormat(schema) },
            system,
            messages: [{ role: "user", content: images?.length ? [...images.map(imageBlock), { type: "text" as const, text }] : text }],
          },
          chat ? { timeout: chatDeadline(), maxRetries: 0 } : undefined,
        );
      } catch (e) {
        if (e instanceof Anthropic.APIConnectionTimeoutError) throw new AiUnavailable("The AI took too long to answer");
        throw e;
      }
      if (response.stop_reason === "refusal") throw new AiUnavailable("The model declined this text");
      if (response.stop_reason === "max_tokens") throw new AiUnavailable("The answer was too long");
      if (!response.parsed_output) throw new AiUnavailable("The model's answer didn't fit the format");
      return response.parsed_output;
    },
  };
}
