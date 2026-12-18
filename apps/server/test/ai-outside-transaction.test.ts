import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { setAi } from "../src/ai/current";
import type { Ai } from "../src/ai/provider";
import { sql } from "../src/db";
import { household, signUp, type TestUser } from "./helpers";

/**
 * The AI can take a minute. While it thinks, the request must not hold a
 * database transaction open: there are only a few connections, and a held
 * transaction keeps its row locks too. The fake AI here looks at Postgres
 * while it "thinks" and counts transactions left open and waiting.
 */
let robin: TestUser, listId: string, householdId: string;
const openWhileThinking: number[] = [];

function watchingAi(answer: unknown): Ai {
  return {
    name: "watching",
    structured: async ({ schema }) => {
      const [row] = await sql<{ n: number }[]>`
        select count(*)::int as n from pg_stat_activity
        where datname = current_database() and state like 'idle in transaction%'`;
      openWhileThinking.push(row!.n);
      return schema.parse(answer);
    },
  };
}

const nothing = { say: "", add: [{ name: "lemons", quantity: 2, unit: null, note: null }], change: [], remove: [], nothingNeeded: false, recipes: [] };

beforeAll(async () => {
  robin = await signUp("Outside-tx");
  householdId = await household([[robin, "owner"]]);
  const res = await robin.request("/api/lists", { method: "POST", body: { name: "Groceries", kind: "household", householdId, visibility: "household" } });
  listId = ((await res.json()) as { id: string }).id;
});
afterEach(() => {
  setAi(null);
  openWhileThinking.length = 0;
});

describe("while the AI thinks, no transaction is held", () => {
  it("in the Home assistant, which still saves what the AI said", async () => {
    setAi(watchingAi(nothing));
    const res = await robin.request(`/api/lists/${listId}/assistant`, { method: "POST", body: { message: "2 lemons", history: [] } });
    expect(res.status).toBe(200);
    expect(openWhileThinking).toEqual([0]);
    const list = (await (await robin.request(`/api/lists/${listId}`)).json()) as { items: { text: string }[] };
    expect(list.items.map((i) => i.text)).toContain("lemons");
  });

  it("in the weekly check-in", async () => {
    setAi(watchingAi(nothing));
    const week = (await (await robin.request("/api/checkins/current?week=2027-02-01")).json()) as { id: string };
    const res = await robin.request(`/api/checkins/${week.id}/messages`, { method: "POST", body: { body: "2 lemons" } });
    expect(res.status).toBe(201);
    expect(openWhileThinking).toEqual([0]);
  });

  it("when suggesting tags", async () => {
    setAi(watchingAi({ tags: ["zesty"] }));
    const res = await robin.request("/api/recipes/suggest-tags", {
      method: "POST",
      body: { title: "Lemon cake", ingredients: ["2 lemons"], steps: ["Bake"], tags: [] },
    });
    expect(res.status).toBe(200);
    expect(openWhileThinking).toEqual([0]);
  });

  it("still answers not found before asking the AI", async () => {
    setAi(watchingAi(nothing));
    const res = await robin.request(`/api/lists/00000000-0000-0000-0000-000000000000/assistant`, { method: "POST", body: { message: "x", history: [] } });
    expect(res.status).toBe(404);
    expect(openWhileThinking).toEqual([]);
  });
});
