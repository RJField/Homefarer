import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";

import { app } from "../src/app";
import { db } from "../src/db";
import { shareLink } from "../src/db/schema";
import { household, signUp, type TestUser } from "./helpers";

let alice: TestUser, bob: TestUser, kid: TestUser, outsider: TestUser, home: string;

beforeAll(async () => {
  [alice, bob, kid, outsider] = await Promise.all([signUp("alice"), signUp("bob"), signUp("kid"), signUp("eve")]);
  home = await household([[alice, "owner"], [bob, "adult"], [kid, "child"]]);
});

async function json<T>(res: Promise<Response>): Promise<T> {
  return (await (await res).json()) as T;
}
const open = async (url: string) => app.request(`/api/public/shares/${url.split("/s/")[1]}`);

describe("share links", () => {
  let recipeId: string;
  let url: string;

  it("lets the owner share a read-only recipe link that works without signing in", async () => {
    recipeId = (
      await json<{ id: string }>(
        alice.request("/api/recipes", {
          method: "POST",
          body: { title: "Grandma's cake", servings: 8, ingredients: [{ quantity: 200, unit: "g", name: "flour" }], steps: ["Bake."], householdId: home, visibility: "household" },
        }),
      )
    ).id;
    const made = await json<{ id: string; url: string; expiresAt: string }>(
      alice.request("/api/shares", { method: "POST", body: { type: "recipe", id: recipeId, expiresInDays: 7 } }),
    );
    url = made.url;
    expect(url).toMatch(/^http:\/\/localhost:3000\/s\/[A-Za-z0-9_-]{32}$/);
    const res = await open(url);
    expect(res.status).toBe(200);
    expect(res.headers.get("x-robots-tag")).toContain("noindex");
    const body = await res.json();
    expect(body).toMatchObject({ type: "recipe", recipe: { title: "Grandma's cake", ingredients: [{ name: "flour" }] } });
    expect(JSON.stringify(body)).not.toMatch(/alice|ownerId|householdId/);
  });

  it("stores only a hash of the link", async () => {
    const rows = await db.select().from(shareLink).where(eq(shareLink.itemId, recipeId));
    expect(JSON.stringify(rows)).not.toContain(url.split("/s/")[1]);
  });

  it("only lets people who can manage the item make links", async () => {
    expect((await kid.request("/api/shares", { method: "POST", body: { type: "recipe", id: recipeId } })).status).toBe(403);
    expect((await outsider.request("/api/shares", { method: "POST", body: { type: "recipe", id: recipeId } })).status).toBe(404);
    expect((await bob.request("/api/shares", { method: "POST", body: { type: "recipe", id: recipeId } })).status).toBe(201);
    expect((await json<unknown[]>(alice.request(`/api/shares?type=recipe&id=${recipeId}`))).length).toBe(2);
    expect((await kid.request(`/api/shares?type=recipe&id=${recipeId}`)).status).toBe(404);
  });

  it("stops working when revoked", async () => {
    const [first] = await json<{ id: string }[]>(alice.request(`/api/shares?type=recipe&id=${recipeId}`));
    const made = await json<{ id: string; url: string }>(alice.request("/api/shares", { method: "POST", body: { type: "recipe", id: recipeId } }));
    expect((await outsider.request(`/api/shares/${made.id}`, { method: "DELETE" })).status).toBe(404);
    expect((await alice.request(`/api/shares/${made.id}`, { method: "DELETE" })).status).toBe(204);
    expect((await open(made.url)).status).toBe(404);
    expect(first).toBeDefined();
  });

  it("stops working when expired, or when the item is gone", async () => {
    const made = await json<{ id: string; url: string }>(alice.request("/api/shares", { method: "POST", body: { type: "recipe", id: recipeId, expiresInDays: 1 } }));
    await db.update(shareLink).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(shareLink.id, made.id));
    expect((await open(made.url)).status).toBe(404);
    await alice.request(`/api/recipes/${recipeId}`, { method: "DELETE" });
    expect((await open(url)).status).toBe(404);
    expect((await app.request("/api/public/shares/not-a-real-token-at-all-xx")).status).toBe(404);
  });

  it("shares a list without saying who added what", async () => {
    const list = await json<{ id: string }>(alice.request("/api/lists", { method: "POST", body: { name: "Party shopping" } }));
    await alice.request(`/api/lists/${list.id}/items`, { method: "POST", body: { text: "balloons", quantity: 20, unit: "piece" } });
    const made = await json<{ url: string }>(alice.request("/api/shares", { method: "POST", body: { type: "list", id: list.id, expiresInDays: null } }));
    const body = await json<{ list: { name: string; items: Record<string, unknown>[] }; expiresAt: null }>(open(made.url));
    expect(body.expiresAt).toBeNull();
    expect(body.list.name).toBe("Party shopping");
    expect(Object.keys(body.list.items[0]!).sort()).toEqual(["checked", "quantity", "text", "unit"]);
  });
});
