import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { anthropicAi } from "../src/ai/anthropic";
import { setAi } from "../src/ai/current";
import { openAiCompatibleAi } from "../src/ai/openai-compatible";
import { AiNoImages, AiUnavailable, type Ai, type AiImage } from "../src/ai/provider";
import { photoDraft, structureRecipeFromPhotos, type AiPhotoRecipe } from "../src/ai/recipe-format";
import { app } from "../src/app";
import { imageType } from "../src/recipes/photos";
import { signUp, type TestUser } from "./helpers";

let alice: TestUser;
beforeAll(async () => {
  alice = await signUp("photo-alice");
});
afterEach(() => setAi(null));

/** The first bytes of a JPEG, enough for the server to know it as one. */
const jpeg = (n: number) => new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, n]);
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);

const answer: AiPhotoRecipe = {
  title: "Lemon and thyme roast chicken",
  description: null,
  servings: 4,
  prepMinutes: 20,
  cookMinutes: 75,
  ingredients: [
    { quantity: 1.6, unit: "kg", name: "whole chicken", note: null, group: null, unclear: false },
    { quantity: null, unit: null, name: " ", note: null, group: null, unclear: true },
    { quantity: 3, unit: "tbsp", name: "olive oil", note: null, group: null, unclear: true },
  ],
  prepSteps: ["Halve the lemons."],
  steps: ["Heat the oven to 200°C.", "", "Roast for 1 hr 15."],
  unclearSteps: [2],
  skippedPages: [3, 3, 9],
  handwritten: false,
  tags: ["chicken"],
};

/** An AI that remembers what it was sent and answers with `reply`. */
function photoAi(reply: () => unknown) {
  const calls: { text: string; system: string; images?: AiImage[] }[] = [];
  const ai: Ai = {
    name: "fake",
    structured: async ({ text, system, schema, images }) => {
      calls.push({ text, system, images });
      return schema.parse(reply());
    },
  };
  return { ai, calls };
}

async function upload(user: TestUser | null, pages: { bytes: Uint8Array; type?: string }[]): Promise<Response> {
  const form = new FormData();
  pages.forEach((p, n) => form.append("page", new File([new Uint8Array(p.bytes)], `page-${n + 1}.jpg`, { type: p.type ?? "image/jpeg" })));
  return app.request("/api/recipes/import/photos", {
    method: "POST",
    headers: user ? { Cookie: user.cookie, Origin: "http://localhost:3000" } : { Origin: "http://localhost:3000" },
    body: form,
  });
}

describe("photo import", () => {
  it("reads the pages in order and says what was hard to read", async () => {
    const { ai, calls } = photoAi(() => answer);
    setAi(ai);
    const res = await upload(alice, [{ bytes: jpeg(1) }, { bytes: png, type: "image/png" }, { bytes: jpeg(3) }]);
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown> & { ingredients: { name: string }[]; steps: string[] };
    expect(body.importedWith).toBe("ai");
    expect(body.title).toBe("Lemon and thyme roast chicken");
    expect(body.ingredients.map((i) => i.name)).toEqual(["whole chicken", "olive oil"]);
    expect(body.steps).toEqual(["Heat the oven to 200°C.", "Roast for 1 hr 15."]);
    // Indices follow the draft once empty lines are dropped; a page past the end is ignored.
    expect(body.photos).toEqual({ pages: 3, skippedPages: [3], unclearIngredients: [1], unclearSteps: [1], handwritten: false });
    const [call] = calls;
    expect(call!.images!.map((i) => [i.mediaType, i.data[11]])).toEqual([["image/jpeg", 1], ["image/png", 13], ["image/jpeg", 3]]);
    expect(call!.system).toContain("photos of the pages");
  });

  it("says AI is needed when the household has none", async () => {
    const res = await upload(alice, [{ bytes: jpeg(1) }]);
    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ code: "ai_off" });
  });

  it("says so when the household's model can't read pictures", async () => {
    setAi({ name: "text-only", structured: async () => { throw new AiNoImages("image input is not supported"); } });
    const res = await upload(alice, [{ bytes: jpeg(1) }]);
    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ code: "ai_no_images" });
  });

  it("asks to try again when the AI doesn't answer", async () => {
    setAi({ name: "down", structured: async () => { throw new AiUnavailable("The AI took too long to answer"); } });
    const res = await upload(alice, [{ bytes: jpeg(1) }]);
    expect(res.status).toBe(502);
    expect(await res.json()).toMatchObject({ code: "ai_failed" });
  });

  it("says when the photos hold no recipe", async () => {
    setAi(photoAi(() => ({ ...answer, title: "", ingredients: [], steps: [], prepSteps: [] })).ai);
    const res = await upload(alice, [{ bytes: jpeg(1) }]);
    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ code: "no_recipe" });
  });

  it("refuses files that aren't photos, too many pages, and strangers", async () => {
    setAi(photoAi(() => answer).ai);
    const notPhoto = await upload(alice, [{ bytes: jpeg(1) }, { bytes: new TextEncoder().encode("%PDF-1.7 hello there") }]);
    expect(notPhoto.status).toBe(400);
    expect(((await notPhoto.json()) as { error: string }).error).toContain("Page 2");
    expect((await upload(alice, Array.from({ length: 11 }, (_, n) => ({ bytes: jpeg(n) })))).status).toBe(400);
    expect((await upload(alice, [])).status).toBe(400);
    expect((await upload(null, [{ bytes: jpeg(1) }])).status).toBe(401);
  });

  it("knows photos by their first bytes", () => {
    expect(imageType(jpeg(0))).toBe("image/jpeg");
    expect(imageType(png)).toBe("image/png");
    expect(imageType(new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 "))).toBe("image/webp");
    expect(imageType(new TextEncoder().encode("GIF89a......"))).toBeNull();
  });

  it("marks a handwritten recipe", () => {
    expect(photoDraft({ ...answer, handwritten: true }, 1)!.info.handwritten).toBe(true);
  });
});

/** A throwaway server that answers every request with `status` and `body`, and keeps what it was sent. */
async function server(status: number, body: (sent: Record<string, unknown>) => unknown) {
  const sent: Record<string, unknown>[] = [];
  const srv: Server = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const json = JSON.parse(raw) as Record<string, unknown>;
    sent.push(json);
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(body(json)));
  });
  await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r));
  return { url: `http://127.0.0.1:${(srv.address() as AddressInfo).port}`, sent, close: () => new Promise((r) => srv.close(r)) };
}

const page: AiImage = { mediaType: "image/jpeg", data: jpeg(7) };

describe("AI providers with photos", () => {
  it("sends pages to an OpenAI-compatible server as image parts", async () => {
    const srv = await server(200, () => ({ choices: [{ message: { content: JSON.stringify(answer) } }] }));
    try {
      await structureRecipeFromPhotos(openAiCompatibleAi({ baseUrl: srv.url, model: "qwen2.5vl" }), [page, page]);
      const messages = srv.sent[0]!.messages as { content: unknown }[];
      const parts = messages[1]!.content as { type: string; image_url?: { url: string } }[];
      expect(parts.map((p) => p.type)).toEqual(["text", "image_url", "image_url"]);
      expect(parts[1]!.image_url!.url).toBe(`data:image/jpeg;base64,${Buffer.from(page.data).toString("base64")}`);
    } finally {
      await srv.close();
    }
  });

  it("knows a text-only model when the server refuses the picture", async () => {
    const srv = await server(400, () => ({ error: { message: "model llama3.2 does not support images" } }));
    try {
      await expect(structureRecipeFromPhotos(openAiCompatibleAi({ baseUrl: srv.url, model: "llama3.2" }), [page])).rejects.toBeInstanceOf(AiNoImages);
    } finally {
      await srv.close();
    }
  });

  it("sends pages to Claude as image blocks before the text", async () => {
    const srv = await server(200, (sent) => ({
      id: "msg_test",
      type: "message",
      role: "assistant",
      model: sent.model,
      content: [{ type: "text", text: JSON.stringify(answer) }],
      stop_reason: "end_turn",
      stop_sequence: null,
      usage: { input_tokens: 10, output_tokens: 10 },
    }));
    try {
      await structureRecipeFromPhotos(anthropicAi({ model: "claude-opus-5-5", apiKey: "k", baseURL: srv.url }), [page]);
      const messages = srv.sent[0]!.messages as { content: { type: string; source?: { media_type: string } }[] }[];
      expect(messages[0]!.content.map((c) => c.type)).toEqual(["image", "text"]);
      expect(messages[0]!.content[0]!.source!.media_type).toBe("image/jpeg");
    } finally {
      await srv.close();
    }
  });
});
