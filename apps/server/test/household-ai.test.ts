import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { setAi } from "../src/ai/current";
import { resetAiLimits } from "../src/ai/limit";
import { resetLinks } from "../src/ai/openrouter-link";
import { openSecret, sealSecret } from "../src/ai/secret";
import { db } from "../src/db";
import { householdAi } from "../src/db/schema";
import { env } from "../src/env";
import { fakeAi, household, signUp, type TestUser } from "./helpers";

/**
 * Advanced AI settings: Homefarer managed, or the household's own AI. A small
 * OpenAI-style server stands in for the household's own model server.
 */
const nothing = { say: "", add: [{ name: "lemons", quantity: 2, unit: null, note: null }], change: [], remove: [], nothingNeeded: false, recipes: [] };
let server: Server, baseUrl: string;
const seen: { auth: string | undefined; system: string }[] = [];
let answerStatus = 200;

let owner: TestUser, adult: TestUser, outsider: TestUser, home: string, listId: string;

beforeAll(async () => {
  server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const { messages } = JSON.parse(body) as { messages: { content: string }[] };
      const system = messages[0]!.content;
      seen.push({ auth: req.headers.authorization, system });
      if (answerStatus !== 200) {
        res.writeHead(answerStatus, { "Content-Type": "application/json" }).end(JSON.stringify({ error: "invalid api key" }));
        return;
      }
      const content = JSON.stringify(system.includes("checks that the connection works") ? { ok: true } : nothing);
      res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ choices: [{ message: { content } }] }));
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;

  [owner, adult, outsider] = await Promise.all([signUp("ai-owner"), signUp("ai-adult"), signUp("ai-outsider")]);
  home = await household([[owner, "owner"], [adult, "adult"]]);
  await household([[outsider, "owner"]]);
  const res = await owner.request("/api/lists", { method: "POST", body: { name: "Groceries", kind: "household", householdId: home, visibility: "household" } });
  listId = ((await res.json()) as { id: string }).id;
});

afterAll(() => new Promise<void>((r) => server.close(() => r())));

afterEach(() => {
  setAi(null);
  env.HOUSEHOLD_AI = "hosted";
  answerStatus = 200;
  seen.length = 0;
  resetAiLimits();
  resetLinks();
  vi.restoreAllMocks();
});

const settings = async (u: TestUser = owner) => (await u.request(`/api/household/${home}/ai`)).json() as Promise<Record<string, any>>;

describe("who sees and changes the household's AI", () => {
  it("starts on Homefarer's AI", async () => {
    setAi(fakeAi(async () => nothing));
    const s = await settings();
    expect(s.mode).toBe("managed");
    expect(s.self).toBeNull();
    expect(s.server).toMatchObject({ managed: true, policy: "hosted" });
  });

  it("is the owner's alone", async () => {
    expect((await adult.request(`/api/household/${home}/ai`)).status).toBe(403);
    expect((await adult.request(`/api/household/${home}/ai/self`, { method: "PUT", body: { provider: "openai", model: "m", apiKey: "sk-x" } })).status).toBe(403);
    expect((await outsider.request(`/api/household/${home}/ai`)).status).toBe(404);
  });
});

describe("self managed", () => {
  it("won't call an address of the household's own unless the server allows it", async () => {
    const res = await owner.request(`/api/household/${home}/ai/self`, { method: "PUT", body: { provider: "custom", model: "qwen3:8b", baseUrl } });
    expect(res.status).toBe(403);
    expect(seen).toHaveLength(0);
  });

  it("checks the connection first, and saves nothing when it fails", async () => {
    env.HOUSEHOLD_AI = "any";
    answerStatus = 401;
    const res = await owner.request(`/api/household/${home}/ai/self`, { method: "PUT", body: { provider: "custom", model: "qwen3:8b", baseUrl, apiKey: "wrong-key" } });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toContain("401");
    expect((await settings()).self).toBeNull();
  });

  it("saves the key encrypted, never shows it, and uses it for everyone in the household", async () => {
    env.HOUSEHOLD_AI = "any";
    let managedCalls = 0;
    setAi(fakeAi(async () => (managedCalls++, nothing)));

    const res = await owner.request(`/api/household/${home}/ai/self`, {
      method: "PUT",
      body: { provider: "custom", model: "qwen3:8b", baseUrl, apiKey: "sk-household-secret-1234" },
    });
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).not.toContain("sk-household-secret");
    expect(JSON.parse(text)).toMatchObject({ mode: "self", self: { provider: "custom", model: "qwen3:8b", keyHint: "1234", linked: false } });

    const [row] = await db.select().from(householdAi).where(eq(householdAi.householdId, home));
    expect(row!.apiKey).not.toContain("sk-household-secret");
    expect(openSecret(row!.apiKey!)).toBe("sk-household-secret-1234");

    // The adult's Home assistant goes to the household's own server, with its key.
    seen.length = 0;
    const chat = await adult.request(`/api/lists/${listId}/assistant`, { method: "POST", body: { message: "2 lemons", history: [] } });
    expect(chat.status).toBe(200);
    expect(seen).toHaveLength(1);
    expect(seen[0]!.auth).toBe("Bearer sk-household-secret-1234");
    expect(managedCalls).toBe(0);

    // Everyone sees which AI is in use, never the key.
    const me = await (await adult.request("/api/me")).text();
    expect(me).not.toContain("sk-household-secret");
    expect(JSON.parse(me).households[0].aiSource).toEqual({ mode: "self", label: "The household's own AI server" });
  });

  it("keeps the saved key when the model changes", async () => {
    env.HOUSEHOLD_AI = "any";
    const res = await owner.request(`/api/household/${home}/ai/self`, { method: "PUT", body: { provider: "custom", model: "llama4", baseUrl } });
    expect(res.status).toBe(200);
    expect(seen[0]!.auth).toBe("Bearer sk-household-secret-1234");
    expect(((await res.json()) as any).self).toMatchObject({ model: "llama4", keyHint: "1234" });
  });

  it("never falls back to Homefarer's AI when its own can't be used", async () => {
    let managedCalls = 0;
    setAi(fakeAi(async () => (managedCalls++, nothing)));
    env.HOUSEHOLD_AI = "hosted"; // The server stopped allowing own servers.
    const me = (await (await owner.request("/api/me")).json()) as { ai: boolean; aiAvailable: boolean };
    expect(me).toMatchObject({ ai: false, aiAvailable: false });
    await owner.request(`/api/lists/${listId}/assistant`, { method: "POST", body: { message: "2 lemons", history: [] } });
    expect(managedCalls).toBe(0);
    expect(seen).toHaveLength(0);
  });
});

describe("Homefarer managed", () => {
  it("switches back, keeping the household's own AI for later", async () => {
    let managedCalls = 0;
    setAi(fakeAi(async () => (managedCalls++, nothing)));
    const res = await owner.request(`/api/household/${home}/ai/mode`, { method: "PUT", body: { mode: "managed" } });
    expect(((await res.json()) as any)).toMatchObject({ mode: "managed", self: { model: "llama4" } });
    await adult.request(`/api/lists/${listId}/assistant`, { method: "POST", body: { message: "2 lemons", history: [] } });
    expect(managedCalls).toBe(1);
    expect(seen).toHaveLength(0);
  });

  it("only offers a pick of Claude models when the server's AI is Claude", async () => {
    setAi(fakeAi(async () => nothing));
    expect((await settings()).server.managedModels).toBe(false);
    const res = await owner.request(`/api/household/${home}/ai/managed`, { method: "PUT", body: { model: "claude-haiku-5-5" } });
    expect(res.status).toBe(400);
    const bad = await owner.request(`/api/household/${home}/ai/managed`, { method: "PUT", body: { model: "gpt-4" } });
    expect(bad.status).toBe(400);
  });

  it("forgets the household's own AI and its key", async () => {
    const res = await owner.request(`/api/household/${home}/ai/self`, { method: "DELETE" });
    expect(((await res.json()) as any)).toMatchObject({ mode: "managed", self: null });
    const [row] = await db.select().from(householdAi).where(eq(householdAi.householdId, home));
    expect(row!.apiKey).toBeNull();
    expect((await owner.request(`/api/household/${home}/ai/mode`, { method: "PUT", body: { mode: "self" } })).status).toBe(400);
  });
});

describe("linking an OpenRouter account", () => {
  it("signs in on OpenRouter and comes back with a key for the household", async () => {
    const res = await owner.request(`/api/household/${home}/ai/openrouter`, { method: "POST", body: { returnTo: "homefarer://household" } });
    const { url } = (await res.json()) as { url: string };
    const auth = new URL(url);
    expect(auth.origin + auth.pathname).toBe("https://openrouter.ai/auth");
    expect(auth.searchParams.get("callback_url")).toBe("http://localhost:3000/api/public/ai-link/openrouter");
    expect(auth.searchParams.get("code_challenge_method")).toBe("S256");
    const state = auth.searchParams.get("state")!;

    const realFetch = globalThis.fetch;
    const exchange = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      if (String(input) !== "https://openrouter.ai/api/v1/auth/keys") return realFetch(input, init);
      const body = JSON.parse(String(init!.body)) as { code: string; code_verifier: string };
      expect(body.code).toBe("the-code");
      expect(body.code_verifier).toMatch(/^[\w-]{40,}$/);
      return new Response(JSON.stringify({ key: "sk-or-linked-9876" }), { status: 200 });
    });

    const back = await (await import("../src/app")).app.request(`/api/public/ai-link/openrouter?code=the-code&state=${state}`);
    expect(back.status).toBe(302);
    expect(back.headers.get("location")).toBe("homefarer://household?ai=linked");
    expect(exchange).toHaveBeenCalledOnce();
    expect((await settings()).self).toMatchObject({ provider: "openrouter", model: "openrouter/auto", keyHint: "9876", linked: true });

    // The state works once.
    const again = await (await import("../src/app")).app.request(`/api/public/ai-link/openrouter?code=the-code&state=${state}`);
    expect(await again.text()).toContain("run out");
  });

  it("only sends the owner back to the app or this server", async () => {
    const res = await owner.request(`/api/household/${home}/ai/openrouter`, { method: "POST", body: { returnTo: "https://evil.example/steal" } });
    const state = new URL(((await res.json()) as { url: string }).url).searchParams.get("state")!;
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 400 }));
    const back = await (await import("../src/app")).app.request(`/api/public/ai-link/openrouter?code=x&state=${state}`);
    expect(back.status).toBe(200);
    expect(await back.text()).toContain("didn't connect");
  });
});

describe("sealed keys", () => {
  it("can't be read once changed", () => {
    const sealed = sealSecret("sk-abc");
    expect(openSecret(sealed)).toBe("sk-abc");
    const [v, iv, tag, data] = sealed.split(".");
    expect(openSecret([v, iv, tag, data!.slice(0, -2) + (data!.endsWith("A") ? "BB" : "AA")].join("."))).toBeNull();
    expect(openSecret("plain-text")).toBeNull();
  });
});
