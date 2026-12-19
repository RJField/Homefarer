import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { AiUnavailable } from "../src/ai";
import { setAi } from "../src/ai/current";
import { NO_CHORES } from "../src/chores/assistant";
import { fakeAi, household, signUp, type TestUser } from "./helpers";

let robin: TestUser, sam: TestUser, outsider: TestUser;
let listId: string, householdId: string;

beforeAll(async () => {
  [robin, sam, outsider] = await Promise.all([signUp("robin"), signUp("sam"), signUp("eve")]);
  householdId = await household([[robin, "owner"], [sam, "adult"]]);
  const res = await robin.request("/api/lists", { method: "POST", body: { name: "Groceries", kind: "household", householdId, visibility: "household" } });
  listId = ((await res.json()) as { id: string }).id;
});
afterEach(() => setAi(null));

/** The Home assistant also answers about chores; these tests are about the list, so it leaves chores alone. */
const homeAi = (answer: Parameters<typeof fakeAi>[0]) => fakeAi(async (text, system) => ({ chores: NO_CHORES, ...((await answer(text, system)) as object) }));

interface Item { id: string; text: string; quantity: number | null; unit: string | null; sources: { source: string; label: string | null; addedBy: string | null }[] }
const items = async () => ((await (await robin.request(`/api/lists/${listId}`)).json()) as { items: Item[] }).items;
const ask = async (u: TestUser, message: string, history: { from: string; text: string }[] = []) => {
  const res = await u.request(`/api/lists/${listId}/assistant`, { method: "POST", body: { message, history } });
  return { status: res.status, body: (await res.json()) as { reply: string; changed: boolean; recipes: { id: string; title: string }[] } };
};

describe("Home assistant", () => {
  it("is only there with AI on, and only for people who can edit the list", async () => {
    expect((await ask(robin, "bananas")).status).toBe(409);
    setAi(homeAi(async () => ({ say: "", add: [], change: [], remove: [], nothingNeeded: false, recipes: [] })));
    expect((await ask(outsider, "bananas")).status).toBe(404);
  });

  it("adds, then changes what it added, and says so", async () => {
    const seen: string[] = [];
    const answers = [
      { say: "", add: [{ name: "bananas", quantity: null, unit: null, note: null }], change: [], remove: [], nothingNeeded: false, recipes: [] },
      { say: "", add: [], change: [{ ref: "1", name: "bananas", quantity: 6, unit: null, note: null }], remove: [], nothingNeeded: false, recipes: [] },
    ];
    setAi(homeAi(async (text) => (seen.push(text), answers[seen.length - 1])));
    let r = await ask(robin, "Banananas\\");
    expect(r.body).toEqual({ reply: "Added bananas to Groceries.", changed: true, choresChanged: false, recipes: [] });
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
    setAi(homeAi(async (text) => (seen.push(text), { say: "Bananas are already on the list.", add: [], change: [], remove: [], nothingNeeded: false, recipes: [] })));
    const r = await ask(sam, "bananas");
    expect(r.body).toEqual({ reply: "Bananas are already on the list.", changed: false, choresChanged: false, recipes: [] });
    // Sam has added nothing; Robin's bananas are part of the rest of the list.
    expect(seen[0]).toMatch(/<their_items>\n\(none yet\)/);
    expect(seen[0]).toMatch(/<rest_of_list>\n6 bananas/);
  });

  it("adds what it can read when the AI fails, says why, and doesn't add things twice", async () => {
    setAi(homeAi(async () => Promise.reject(new AiUnavailable("The AI server answered 404: model not found"))));
    let r = await ask(sam, "2 lemons");
    expect(r.body.reply).toBe("Added 2 lemons to Groceries. The AI didn't answer (The AI server answered 404: model not found), so I went by what you typed.");
    r = await ask(sam, "Lemon");
    expect(r.body).toEqual({
      reply: "Lemons is already on the list. The AI didn't answer (The AI server answered 404: model not found), so I went by what you typed.",
      changed: false,
      choresChanged: false,
      recipes: [],
    });
    expect((await items()).filter((i) => i.text === "lemons")).toHaveLength(1);
  });
});

describe("Home assistant and recipes", () => {
  const quiet = { say: "", add: [], change: [], remove: [], nothingNeeded: false };
  const recipe = async (u: TestUser, title: string, ingredients: string[], share: boolean) => {
    const body = { title, servings: 4, ingredients: ingredients.map((name) => ({ name })), prepSteps: [], steps: ["Cook."] };
    const { id } = (await (await u.request("/api/recipes", { method: "POST", body })).json()) as { id: string };
    if (share) await u.request(`/api/recipes/${id}/sharing`, { method: "PUT", body: { householdId, visibility: "household" } });
    return id;
  };
  let curry: string;

  beforeAll(async () => {
    curry = await recipe(robin, "Chickpea curry", ["chickpeas", "coconut milk", "spinach"], true);
    await recipe(robin, "Robin's secret stew", ["chickpeas", "beef"], false);
    await recipe(outsider, "Eve's chickpea salad", ["chickpeas"], true);
  });

  it("looks through the recipes this person can see, and links the ones it names", async () => {
    const seen: string[] = [];
    setAi(homeAi(async (text) => (seen.push(text), { ...quiet, say: "You could make the chickpea curry.", recipes: ["r1", "r9"] })));
    const r = await ask(sam, "what can I make with chickpeas?");
    expect(r.body).toEqual({ reply: "You could make the chickpea curry.", changed: false, choresChanged: false, recipes: [{ id: curry, title: "Chickpea curry" }] });
    expect(seen[0]).toMatch(/<recipes>\nref r1: Chickpea curry/);
    expect(seen[0]).toContain("ingredients: chickpeas, coconut milk, spinach");
    // Not Robin's private stew, nor someone else's recipe.
    expect(seen[0]).not.toMatch(/stew|salad/);
  });

  it("puts the recipes that fit first", async () => {
    await recipe(robin, "Pancakes", ["flour", "eggs", "milk"], true);
    const seen: string[] = [];
    setAi(homeAi(async (text) => (seen.push(text), { ...quiet, recipes: [] })));
    await ask(sam, "anything with spinach?");
    expect(seen[0]).toMatch(/<recipes>\nref r1: Chickpea curry/);
    await ask(sam, "something with eggs");
    expect(seen[1]).toMatch(/<recipes>\nref r1: Pancakes/);
  });

  it("keeps recipes from the AI when the owner turns that off", async () => {
    // Only the owner switches it.
    expect((await sam.request(`/api/household/${householdId}/settings`, { method: "PUT", body: { aiRecipes: false } })).status).toBe(403);
    expect((await robin.request(`/api/household/${householdId}/settings`, { method: "PUT", body: { aiRecipes: false } })).status).toBe(200);
    const me = (await (await sam.request("/api/me")).json()) as { households: { aiRecipes: boolean }[] };
    expect(me.households[0]!.aiRecipes).toBe(false);
    const seen: string[] = [];
    // Refs it makes up anyway lead nowhere.
    setAi(homeAi(async (text) => (seen.push(text), { ...quiet, say: "I can't see your recipes.", recipes: ["r1"] })));
    const r = await ask(sam, "what can I make with chickpeas?");
    expect(r.body.recipes).toEqual([]);
    expect(seen[0]).not.toContain("<recipes>");
    expect(seen[0]).not.toContain("Chickpea");
    await robin.request(`/api/household/${householdId}/settings`, { method: "PUT", body: { aiRecipes: true } });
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
    setAi(homeAi(async (text) => (seen.push(text), { say: "", add: [{ name: "milk", quantity: null, unit: null, note: null }], change: [], remove: [], nothingNeeded: false })));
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
