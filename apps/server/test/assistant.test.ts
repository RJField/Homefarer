import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { AiUnavailable } from "../src/ai";
import { setAi } from "../src/ai/current";
import { fakeAi, household, signUp, type TestUser } from "./helpers";

let robin: TestUser, sam: TestUser, outsider: TestUser;
let listId: string;

beforeAll(async () => {
  [robin, sam, outsider] = await Promise.all([signUp("robin"), signUp("sam"), signUp("eve")]);
  const householdId = await household([[robin, "owner"], [sam, "adult"]]);
  const res = await robin.request("/api/lists", { method: "POST", body: { name: "Groceries", kind: "household", householdId, visibility: "household" } });
  listId = ((await res.json()) as { id: string }).id;
});
afterEach(() => setAi(null));

interface Item { id: string; text: string; quantity: number | null; unit: string | null; sources: { source: string; label: string | null; addedBy: string | null }[] }
const items = async () => ((await (await robin.request(`/api/lists/${listId}`)).json()) as { items: Item[] }).items;
const ask = async (u: TestUser, message: string, history: { from: string; text: string }[] = []) => {
  const res = await u.request(`/api/lists/${listId}/assistant`, { method: "POST", body: { message, history } });
  return { status: res.status, body: (await res.json()) as { reply: string; changed: boolean } };
};

describe("Home assistant", () => {
  it("is only there with AI on, and only for people who can edit the list", async () => {
    expect((await ask(robin, "bananas")).status).toBe(409);
    setAi(fakeAi(async () => ({ say: "", add: [], change: [], remove: [], nothingNeeded: false })));
    expect((await ask(outsider, "bananas")).status).toBe(404);
  });

  it("adds, then changes what it added, and says so", async () => {
    const seen: string[] = [];
    const answers = [
      { say: "", add: [{ name: "bananas", quantity: null, unit: null, note: null }], change: [], remove: [], nothingNeeded: false },
      { say: "", add: [], change: [{ ref: "1", name: "bananas", quantity: 6, unit: null, note: null }], remove: [], nothingNeeded: false },
    ];
    setAi(fakeAi(async (text) => (seen.push(text), answers[seen.length - 1])));
    let r = await ask(robin, "Banananas\\");
    expect(r.body).toEqual({ reply: "Added bananas to Groceries.", changed: true });
    expect(seen[0]).toMatch(/Banananas/);
    r = await ask(robin, "make that 6", [{ from: "person", text: "Banananas\\" }, { from: "homefarer", text: r.body.reply }]);
    expect(r.body.reply).toBe("Changed bananas to 6 bananas.");
    expect(seen[1]).toContain("ref 1: bananas");
    expect(seen[1]).toContain("You: Added bananas");
    const bananas = (await items()).filter((i) => i.text === "bananas");
    expect(bananas.map((i) => i.quantity)).toEqual([6]);
    // Shown as asked on Home, by Robin.
    expect(bananas[0]!.sources).toMatchObject([{ source: "chat", label: "Home", addedBy: robin.id }]);
  });

  it("answers without adding, and keeps its own items apart from the check-in", async () => {
    const seen: string[] = [];
    setAi(fakeAi(async (text) => (seen.push(text), { say: "Bananas are already on the list.", add: [], change: [], remove: [], nothingNeeded: false })));
    const r = await ask(sam, "bananas");
    expect(r.body).toEqual({ reply: "Bananas are already on the list.", changed: false });
    // Sam has added nothing; Robin's bananas are part of the rest of the list.
    expect(seen[0]).toMatch(/<their_items>\n\(none yet\)/);
    expect(seen[0]).toMatch(/<rest_of_list>\n6 bananas/);
  });

  it("adds what it can read when the AI fails, says why, and doesn't add things twice", async () => {
    setAi(fakeAi(async () => Promise.reject(new AiUnavailable("The AI server answered 404: model not found"))));
    let r = await ask(sam, "2 lemons");
    expect(r.body.reply).toBe("Added 2 lemons to Groceries. The AI didn't answer (The AI server answered 404: model not found), so I went by what you typed.");
    r = await ask(sam, "Lemon");
    expect(r.body).toEqual({
      reply: "Lemons is already on the list. The AI didn't answer (The AI server answered 404: model not found), so I went by what you typed.",
      changed: false,
    });
    expect((await items()).filter((i) => i.text === "lemons")).toHaveLength(1);
  });
});

describe("hand-added items", () => {
  it("say who added them", async () => {
    await sam.request(`/api/lists/${listId}/items`, { method: "POST", body: { text: "bread" } });
    const bread = (await items()).find((i) => i.text === "bread")!;
    expect(bread.sources).toMatchObject([{ source: "manual", addedBy: sam.id }]);
  });
});

describe("household words", () => {
  it("are shared in the household, added by anyone, and removed by the owner", async () => {
    expect((await robin.request("/api/words", { method: "POST", body: { words: ["Pomelo", "kombucha"] } })).status).toBe(204);
    // Anyone keeps a spelling on a list, which adds the word.
    expect((await sam.request("/api/words", { method: "POST", body: { words: ["pomelo", "yuzu"] } })).status).toBe(204);
    expect(await (await sam.request("/api/words")).json()).toEqual(["kombucha", "pomelo", "yuzu"]);
    expect(await (await outsider.request("/api/words")).json()).toEqual([]);
    expect((await sam.request("/api/words/pomelo", { method: "DELETE" })).status).toBe(403);
    await robin.request("/api/words/pomelo", { method: "DELETE" });
    await robin.request("/api/words/yuzu", { method: "DELETE" });
    expect(await (await robin.request("/api/words")).json()).toEqual(["kombucha"]);
  });
});

describe("AI settings", () => {
  it("don't send Claude requests to a leftover local model server", async () => {
    const { aiFromEnv } = await import("../src/ai");
    const ai = aiFromEnv({ AI_PROVIDER: "anthropic", AI_BASE_URL: "http://host.docker.internal:11434/v1", AI_MODEL: "qwen3:8b", AI_API_KEY: "sk-test" });
    expect(ai?.name).toBe("anthropic:claude-opus-5-5");
  });

  it("drop quotes, spaces and Windows line endings around values", async () => {
    const { loadEnv } = await import("../src/env");
    const env = loadEnv({ ...process.env, AI_PROVIDER: "anthropic\r", AI_API_KEY: '"sk-ant-abc"\r', AI_MODEL: " ", AI_BASE_URL: "" });
    expect(env).toMatchObject({ AI_PROVIDER: "anthropic", AI_API_KEY: "sk-ant-abc", AI_MODEL: undefined, AI_BASE_URL: undefined });
  });
});

describe("household AI setting", () => {
  it("lets the owner turn AI off for the whole household, and back on", async () => {
    const [owner, kid, other] = await Promise.all([signUp("owner"), signUp("kid"), signUp("neighbour")]);
    const home = await household([[owner, "owner"], [kid, "child"]]);
    await household([[other, "owner"]]);
    const seen: string[] = [];
    setAi(fakeAi(async (text) => (seen.push(text), { say: "", add: [{ name: "milk", quantity: null, unit: null, note: null }], change: [], remove: [], nothingNeeded: false })));
    const me = async (u: TestUser) => (await (await u.request("/api/me")).json()) as { ai: boolean; aiAvailable: boolean; households: { aiEnabled: boolean }[] };

    expect(await me(kid)).toMatchObject({ ai: true, aiAvailable: true, households: [{ aiEnabled: true }] });
    expect((await kid.request(`/api/household/${home}/settings`, { method: "PUT", body: { aiEnabled: false } })).status).toBe(403);
    expect((await other.request(`/api/household/${home}/settings`, { method: "PUT", body: { aiEnabled: false } })).status).toBe(404);
    expect((await owner.request(`/api/household/${home}/settings`, { method: "PUT", body: { aiEnabled: false } })).status).toBe(200);

    expect(await me(kid)).toMatchObject({ ai: false, aiAvailable: true, households: [{ aiEnabled: false }] });
    // Another household is untouched.
    expect(await me(other)).toMatchObject({ ai: true });

    // The check-in goes by the rules and says AI is off; nothing reaches the AI.
    const checkin = (await (await kid.request("/api/checkins/current?week=2027-04-05")).json()) as { id: string; ai: boolean; list: { id: string } };
    expect(checkin.ai).toBe(false);
    await kid.request(`/api/checkins/${checkin.id}/messages`, { method: "POST", body: { body: "bread" } });
    const res = await kid.request(`/api/lists/${checkin.list.id}/assistant`, { method: "POST", body: { message: "milk" } });
    expect(res.status).toBe(409);
    expect(seen).toEqual([]);

    await owner.request(`/api/household/${home}/settings`, { method: "PUT", body: { aiEnabled: true } });
    expect(await me(kid)).toMatchObject({ ai: true });
  });
});
