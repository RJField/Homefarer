import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import WebSocket from "ws";
import { startServer } from "../src/server";
import { household, signUp, type TestUser } from "./helpers";

let server: ReturnType<typeof startServer>;
let port: number;
let alice: TestUser, bob: TestUser, outsider: TestUser, home: string;

beforeAll(async () => {
  server = await new Promise<ReturnType<typeof startServer>>((done) => {
    const s = startServer(0, (info: AddressInfo) => {
      port = info.port;
      done(s);
    });
  });
  [alice, bob, outsider] = await Promise.all([signUp("alice"), signUp("bob"), signUp("eve")]);
  home = await household([[alice, "owner"], [bob, "adult"]]);
});

afterAll(() => new Promise<void>((done) => server.close(() => done())));

/** Opens a live connection as the user and collects what arrives. */
async function listen(user: TestUser) {
  const messages: unknown[] = [];
  const ws = new WebSocket(`ws://localhost:${port}/api/live`, { headers: { Cookie: user.cookie } });
  ws.on("message", (data) => messages.push(JSON.parse(String(data))));
  await new Promise((ok, fail) => {
    ws.once("open", ok);
    ws.once("error", fail);
  });
  return { messages, close: () => ws.close() };
}

const settle = () => new Promise((r) => setTimeout(r, 150));

describe("live updates", () => {
  it("refuses a connection without a session", async () => {
    const ws = new WebSocket(`ws://localhost:${port}/api/live`);
    const status = await new Promise<number>((done) => ws.once("unexpected-response", (_req, res) => done(res.statusCode!)));
    expect(status).toBe(401);
  });

  it("tells household members about changes to a shared list, and nobody else", async () => {
    const [bobLive, eveLive] = await Promise.all([listen(bob), listen(outsider)]);
    const list = (await (await alice.request("/api/lists", {
      method: "POST",
      body: { name: "Shared", householdId: home, visibility: "household" },
    })).json()) as { id: string };
    await alice.request(`/api/lists/${list.id}/items`, { method: "POST", body: { text: "Milk" } });
    await settle();

    expect(bobLive.messages).toContainEqual({ type: "list", id: list.id });
    expect(eveLive.messages).toEqual([]);
    bobLive.close();
    eveLive.close();
  });

  it("says nothing to the household about a private list", async () => {
    const bobLive = await listen(bob);
    const list = (await (await alice.request("/api/lists", {
      method: "POST",
      body: { name: "Private", householdId: home },
    })).json()) as { id: string };
    await alice.request(`/api/lists/${list.id}/items`, { method: "POST", body: { text: "Gift" } });
    await settle();

    expect(bobLive.messages).toEqual([]);
    bobLive.close();
  });

  it("tells people who just lost access, so the list leaves their screen", async () => {
    const list = (await (await alice.request("/api/lists", {
      method: "POST",
      body: { name: "Was shared", householdId: home, visibility: "household" },
    })).json()) as { id: string };
    const bobLive = await listen(bob);
    await alice.request(`/api/lists/${list.id}/sharing`, { method: "PUT", body: { householdId: home, visibility: "private" } });
    await settle();

    expect(bobLive.messages).toContainEqual({ type: "list", id: list.id });
    bobLive.close();
  });
});

describe("offline replays", () => {
  it("adds an item once even when the same edit arrives twice", async () => {
    const list = (await (await alice.request("/api/lists", { method: "POST", body: { name: "Replay" } })).json()) as {
      id: string;
    };
    const id = crypto.randomUUID();
    const first = await alice.request(`/api/lists/${list.id}/items`, { method: "POST", body: { id, text: "Eggs" } });
    const again = await alice.request(`/api/lists/${list.id}/items`, { method: "POST", body: { id, text: "Eggs" } });
    expect(first.status).toBe(201);
    expect(again.status).toBe(200);

    const items = ((await (await alice.request(`/api/lists/${list.id}`)).json()) as { items: unknown[] }).items;
    expect(items).toHaveLength(1);
  });
});
