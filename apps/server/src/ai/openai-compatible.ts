import { z } from "zod";

import { AiNoImages, AiUnavailable, chatDeadline, imageDataUrl, type Ai } from "./provider";

const NO_IMAGES = /image|vision|multi-?modal|modalit/i;

/**
 * Any server with an OpenAI-style chat completions endpoint: Ollama,
 * llama.cpp, vLLM, LM Studio, or a hosted service. This is how a household
 * keeps its text on its own hardware.
 */
export function openAiCompatibleAi(options: { baseUrl: string; model: string; apiKey?: string }): Ai {
  const endpoint = `${options.baseUrl.replace(/\/+$/, "")}/chat/completions`;

  return {
    name: `openai-compatible:${options.model}`,
    async structured({ system, text, schema, chat, images }) {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(options.apiKey ? { Authorization: `Bearer ${options.apiKey}` } : {}),
        },
        body: JSON.stringify({
          model: options.model,
          temperature: 0,
          response_format: {
            type: "json_schema",
            json_schema: { name: "answer", strict: true, schema: z.toJSONSchema(schema, { target: "draft-7" }) },
          },
          messages: [
            { role: "system", content: system },
            {
              role: "user",
              content: images?.length
                ? [{ type: "text", text }, ...images.map((i) => ({ type: "image_url", image_url: { url: imageDataUrl(i) } }))]
                : text,
            },
          ],
        }),
        signal: AbortSignal.timeout(chat ? chatDeadline() : 180_000),
      }).catch((e: unknown) => {
        if (e instanceof Error && e.name === "TimeoutError") throw new AiUnavailable("The AI took too long to answer");
        throw e;
      });
      if (!res.ok) {
        // Servers say what's wrong, such as "model 'qwen3:8b' not found": worth passing on.
        const detail = (await res.text().catch(() => "")).replace(/\s+/g, " ").trim().slice(0, 200);
        // Text-only models refuse pictures in many ways: "image input is not supported",
        // "model does not support vision", "Invalid content type. image_url is only supported by certain models".
        if (images?.length && res.status >= 400 && res.status < 500 && NO_IMAGES.test(detail)) throw new AiNoImages(detail);
        throw new AiUnavailable(`The AI server answered ${res.status}${detail ? `: ${detail}` : ""}`);
      }
      const body = (await res.json()) as { choices?: { message?: { content?: string | null } }[] };
      const content = body.choices?.[0]?.message?.content;
      if (!content) throw new AiUnavailable("The AI server sent an empty answer");
      let data: unknown;
      try {
        // Some local models wrap JSON in a code fence despite the schema.
        // Thinking models (Qwen3, DeepSeek R1) may put their reasoning first, in <think> tags.
        const json = content.replace(/<think>[\s\S]*?<\/think>/g, "").replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, "");
        data = JSON.parse(json);
      } catch {
        throw new AiUnavailable("The AI server's answer wasn't JSON");
      }
      const parsed = schema.safeParse(data);
      if (!parsed.success) throw new AiUnavailable("The AI server's answer didn't fit the format");
      return parsed.data;
    },
  };
}
