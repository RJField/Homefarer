import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { anthropicAi } from "../src/ai/anthropic";
import { setAi } from "../src/ai/current";
import { openAiCompatibleAi } from "../src/ai/openai-compatible";
import { AiUnavailable, type Ai } from "../src/ai/provider";
import { languageRule, structureRecipe, toDraft, type AiRecipe } from "../src/ai/recipe-format";
import { app } from "../src/app";
import { recipePdf } from "../src/recipes/cookbook";
import { recipeFromText } from "../src/recipes/from-text";
import { fakeAi, household, signUp, type TestUser } from "./helpers";

let alice: TestUser;
beforeAll(async () => {
  alice = await signUp("alice");
});
afterEach(() => setAi(null));


const stew = {
  title: "Lentil stew",
  description: null,
  servings: 4,
  prepMinutes: 15,
  cookMinutes: 40,
  tags: ["vegetarian"],
  sourceUrl: null,
  ingredients: [
    { quantity: 250, unit: "g", name: "red lentils", note: null, group: null },
    { quantity: 2, unit: null, name: "carrots", note: null, group: null },
    { quantity: 1, unit: "l", name: "vegetable stock", note: null, group: null },
  ],
  prepSteps: [],
  steps: ["Fry the onion. Meanwhile peel and dice the carrots, then add them.", "Add lentils and stock and simmer 30 minutes."],
};

const aiAnswer: AiRecipe = {
  title: "Lentil stew",
  description: null,
  servings: 4,
  prepMinutes: 15,
  cookMinutes: 40,
  ingredients: [
    { quantity: 250, unit: "g", name: "red lentils", note: "rinsed", group: null },
    { quantity: 2, unit: null, name: "carrots", note: "peeled and diced", group: null },
    { quantity: 1, unit: "litre", name: "vegetable stock", note: null, group: null },
  ],
  prepSteps: ["Peel and dice the carrots.", "Rinse the lentils.", "Measure out the stock."],
  steps: ["Fry the onion, then add the diced carrots.", "Add the rinsed lentils and the stock and simmer 30 minutes."],
  tags: ["Vegetarian", "vegetarian", "stew"],
};

async function uploadPdf(user: TestUser, bytes: Uint8Array, name = "recipe.pdf"): Promise<Response> {
  const form = new FormData();
  form.append("file", new File([new Uint8Array(bytes)], name, { type: "application/pdf" }));
  return app.request("/api/recipes/import/pdf", {
    method: "POST",
    headers: { Cookie: user.cookie, Origin: "http://localhost:3000" },
    body: form,
  });
}

describe("PDF import", () => {
  it("reads back a long title that wraps in our own header", async () => {
    const title = "Grandma's slow-roasted tomato and garlic soup with crunchy croutons";
    const res = await uploadPdf(alice, await recipePdf({ ...stew, title }, { householdName: "Field family", cast: [] }));
    expect(((await res.json()) as { title: string }).title).toBe(title);
  });

  it("reads a recipe PDF with rules when AI is off", async () => {
    const res = await uploadPdf(alice, await recipePdf(stew));
    expect(res.status).toBe(200);
    const draft = (await res.json()) as Record<string, unknown> & { ingredients: { name: string }[]; prepSteps: string[] };
    expect(draft.importedWith).toBe("rules");
    expect(draft.title).toBe("Lentil stew");
    expect(draft.prepMinutes).toBe(15);
    expect(draft.ingredients.map((i) => i.name)).toEqual(["red lentils", "carrots", "vegetable stock"]);
    // The rules still give a mise en place, built from the ingredients.
    expect(draft.prepSteps.some((s) => s.startsWith("Measure out"))).toBe(true);
  });

  it("refuses files that aren't PDFs, and people who aren't signed in", async () => {
    expect((await uploadPdf(alice, new TextEncoder().encode("hello, not a pdf"))).status).toBe(400);
    const form = new FormData();
    form.append("file", new File([new Uint8Array(await recipePdf(stew))], "r.pdf"));
    expect((await app.request("/api/recipes/import/pdf", { method: "POST", body: form })).status).toBe(401);
  });

  it("hands only the recipe text to the AI and uses its mise en place", async () => {
    const seen: string[] = [];
    setAi(fakeAi(async (text) => (seen.push(text), aiAnswer)));
    const res = await uploadPdf(alice, await recipePdf(stew));
    const draft = (await res.json()) as { importedWith: string; prepSteps: string[]; ingredients: { unit: string | null }[]; tags: string[] };
    expect(draft.importedWith).toBe("ai");
    expect(draft.prepSteps[0]).toBe("Peel and dice the carrots.");
    expect(draft.ingredients[2]!.unit).toBe("l");
    expect(draft.tags).toEqual(["vegetarian", "stew"]);
    expect(seen).toHaveLength(1);
    expect(seen[0]).toContain("red lentils");
    expect(seen[0]).not.toContain("alice");
  });

  it("falls back to the rules, with a notice, when the AI fails", async () => {
    setAi(fakeAi(async () => Promise.reject(new AiUnavailable("down"))));
    const draft = (await (await uploadPdf(alice, await recipePdf(stew))).json()) as { importedWith: string; notice: string };
    expect(draft.importedWith).toBe("rules");
    expect(draft.notice).toMatch(/simple rules/);
  });
});

describe("recipe language", () => {
  it("keeps the source's language unless the household picks one", async () => {
    expect(languageRule(null)).toMatch(/same language as the source recipe\. Do not translate/);
    expect(languageRule("de")).toMatch(/in German\. If the source is in another language, translate it/);
    // A code the app doesn't know falls back to keeping the original.
    expect(languageRule("xx")).toBe(languageRule(null));
  });

  it("tells the AI the household's language, which only the owner sets", async () => {
    const owner = await signUp("owner");
    const kid = await signUp("kid");
    const householdId = await household([[owner, "owner"], [kid, "child"]]);
    const prompts: string[] = [];
    setAi(fakeAi(async (_text, system) => (prompts.push(system), aiAnswer)));

    await uploadPdf(owner, await recipePdf(stew));
    expect(prompts.at(-1)).toMatch(/Do not translate/);
    const me = async (u: TestUser) =>
      ((await (await u.request("/api/me")).json()) as { households: { recipeLanguage: string | null }[] }).households[0]!.recipeLanguage;
    expect(await me(owner)).toBeNull();

    const set = (u: TestUser, recipeLanguage: unknown) =>
      u.request(`/api/household/${householdId}/settings`, { method: "PUT", body: { recipeLanguage } });
    expect((await set(kid, "en")).status).toBe(403);
    expect((await set(owner, "klingon")).status).toBe(400);
    const res = await set(owner, "en");
    expect(res.status).toBe(200);
    expect(((await res.json()) as { recipeLanguage: string }).recipeLanguage).toBe("en");
    expect(await me(kid)).toBe("en");

    await uploadPdf(kid, await recipePdf(stew));
    expect(prompts.at(-1)).toMatch(/in English\. If the source is in another language, translate it/);

    expect((await set(owner, null)).status).toBe(200);
    await uploadPdf(owner, await recipePdf(stew));
    expect(prompts.at(-1)).toMatch(/Do not translate/);
  });
});

describe("toDraft", () => {
  it("cleans the model's answer", () => {
    const d = toDraft(
      { ...aiAnswer, servings: 0, prepSteps: [], ingredients: [{ quantity: -1, unit: "bunch", name: " parsley ", note: "", group: " " }] },
      null,
      null,
    )!;
    expect(d.servings).toBe(4);
    expect(d.ingredients[0]).toEqual({ quantity: null, unit: null, name: "parsley", note: null, group: null });
    expect(d.prepSteps).toEqual(["Measure out parsley."]);
  });

  it("returns nothing for an answer without a recipe", () => {
    expect(toDraft({ ...aiAnswer, title: "", ingredients: [], steps: [] }, null, null)).toBeNull();
  });
});

describe("recipeFromText", () => {
  it("keeps groups and joins wrapped steps", () => {
    const d = recipeFromText(
      [
        "Grandma's apple cake",
        "Serves 8",
        "Ingredients",
        "For the cake:",
        "200 g flour",
        "3 apples, peeled",
        "For the topping",
        "2 tbsp sugar",
        "Method",
        "1. Mix the flour",
        "with the apples.",
        "2. Bake 40 minutes.",
      ].join("\n"),
    )!;
    expect(d.servings).toBe(8);
    expect(d.ingredients.map((i) => i.group)).toEqual(["For the cake", "For the cake", "For the topping"]);
    expect(d.steps).toEqual(["Mix the flour with the apples.", "Bake 40 minutes."]);
    expect(d.prepSteps[0]).toMatch(/apples/);
  });

  it("skips a letter-spaced label above the title", () => {
    const d = recipeFromText(
      ["F I E L D FA M I LY · Q U I C K", "Weeknight tomato", "pasta", "Serves 4", "Ingredients", "400 g spaghetti", "Method", "1. Boil."].join("\n"),
    )!;
    expect(d.title).toBe("Weeknight tomato pasta");
    // A title in plain capitals is still a title.
    expect(recipeFromText(["SUNDAY ROAST", "Ingredients", "1 chicken", "Method", "1. Roast."].join("\n"))!.title).toBe("SUNDAY ROAST");
  });

  it("gives up on text without the headings", () => {
    expect(recipeFromText("Dear Robin,\nthanks for dinner!")).toBeNull();
  });
});

/** A throwaway HTTP server that records requests and answers with `reply`. */
async function fakeServer(reply: (body: Record<string, unknown>, req: IncomingMessage) => unknown) {
  const requests: { url: string; headers: IncomingMessage["headers"]; body: Record<string, unknown> }[] = [];
  const server: Server = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw) as Record<string, unknown>;
    requests.push({ url: req.url ?? "", headers: req.headers, body });
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify(reply(body, req)));
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { url, requests, close: () => new Promise((r) => server.close(r)) };
}

describe("AI providers", () => {
  it("asks an OpenAI-compatible server for schema-shaped JSON", async () => {
    const srv = await fakeServer(() => ({ choices: [{ message: { content: "```json\n" + JSON.stringify(aiAnswer) + "\n```" } }] }));
    try {
      const ai: Ai = openAiCompatibleAi({ baseUrl: `${srv.url}/v1/`, model: "llama3.2", apiKey: "k" });
      expect(await structureRecipe(ai, "Lentil stew ...")).toEqual(aiAnswer);
      const [req] = srv.requests;
      expect(req!.url).toBe("/v1/chat/completions");
      expect(req!.headers.authorization).toBe("Bearer k");
      expect(req!.body.model).toBe("llama3.2");
      expect((req!.body.response_format as { type: string }).type).toBe("json_schema");
    } finally {
      await srv.close();
    }
  });

  it("rejects an OpenAI-compatible answer that doesn't fit", async () => {
    const srv = await fakeServer(() => ({ choices: [{ message: { content: '{"title": 3}' } }] }));
    try {
      await expect(structureRecipe(openAiCompatibleAi({ baseUrl: srv.url, model: "m" }), "x")).rejects.toBeInstanceOf(AiUnavailable);
    } finally {
      await srv.close();
    }
  });

  it("calls Claude with structured output and the refusal fallback", async () => {
    const srv = await fakeServer((body) => ({
      id: "msg_test",
      type: "message",
      role: "assistant",
      model: body.model,
      content: [{ type: "text", text: JSON.stringify(aiAnswer) }],
      stop_reason: "end_turn",
      stop_sequence: null,
      usage: { input_tokens: 10, output_tokens: 10 },
    }));
    try {
      const ai = anthropicAi({ model: "claude-opus-5-5", apiKey: "test-key", baseURL: srv.url });
      expect(await structureRecipe(ai, "Lentil stew ...")).toEqual(aiAnswer);
      const [req] = srv.requests;
      expect(req!.url).toMatch(/^\/v1\/messages/);
      expect(req!.body.model).toBe("claude-opus-5-5");
      expect(req!.body.fallbacks).toBe("default");
      expect(String(req!.headers["anthropic-beta"])).toContain("server-side-fallback-2026-07-01");
      const output = req!.body.output_config as { effort: string; format: { type: string } };
      expect(output.effort).toBe("medium");
      expect(output.format.type).toBe("json_schema");
    } finally {
      await srv.close();
    }
  });

  it("treats a refusal as unavailable", async () => {
    const srv = await fakeServer((body) => ({
      id: "msg_test", type: "message", role: "assistant", model: body.model, content: [],
      stop_reason: "refusal", stop_sequence: null, usage: { input_tokens: 1, output_tokens: 0 },
    }));
    try {
      const ai = anthropicAi({ model: "claude-opus-5-5", apiKey: "test-key", baseURL: srv.url });
      await expect(structureRecipe(ai, "x")).rejects.toBeInstanceOf(AiUnavailable);
    } finally {
      await srv.close();
    }
  });
});
