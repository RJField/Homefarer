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

  describe("the page a link opens", () => {
    const page = async (url: string) => app.request(`/s/${url.split("/s/")[1]}`);
    const meta = (html: string, prop: string) => html.match(new RegExp(`<meta (?:property|name)="${prop}" content="([^"]*)"`))?.[1];

    it("gives link previews (iOS share sheet, Messages) the title, icon and picture, and nothing more", async () => {
      const id = (
        await json<{ id: string }>(
          alice.request("/api/recipes", {
            method: "POST",
            body: { title: `Mum's "best" <pie>`, description: "Secret family notes", servings: 4, ingredients: [{ quantity: 1, unit: "kg", name: "apples" }], steps: ["Bake."], householdId: home, visibility: "household" },
          }),
        )
      ).id;
      const made = await json<{ url: string }>(alice.request("/api/shares", { method: "POST", body: { type: "recipe", id } }));
      const res = await page(made.url);
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toContain("text/html");
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(res.headers.get("x-robots-tag")).toContain("noindex");
      const html = await res.text();
      expect(meta(html, "og:title")).toBe("Mum&#39;s &quot;best&quot; &lt;pie&gt;");
      expect(html).toContain("<title>Mum&#39;s &quot;best&quot; &lt;pie&gt;</title>");
      expect(meta(html, "og:site_name")).toBe("Homefarer");
      expect(meta(html, "og:url")).toBe(made.url);
      expect(meta(html, "og:image")).toBe("http://localhost:3000/share-preview.png?v=2");
      expect(meta(html, "robots")).toContain("noindex");
      expect(html).toContain('<link rel="apple-touch-icon" href="http://localhost:3000/apple-touch-icon.png?v=2" />');
      expect(html).not.toMatch(/apples|Secret family notes|alice/);
    });

    it("names a list by its name", async () => {
      const list = await json<{ id: string }>(alice.request("/api/lists", { method: "POST", body: { name: "Camping trip" } }));
      const made = await json<{ url: string }>(alice.request("/api/shares", { method: "POST", body: { type: "list", id: list.id } }));
      const html = await (await page(made.url)).text();
      expect(meta(html, "og:title")).toBe("Camping trip");
      expect(meta(html, "og:description")).toContain("shopping list");
    });

    it("gives away nothing for a link that doesn't work", async () => {
      const list = await json<{ id: string }>(alice.request("/api/lists", { method: "POST", body: { name: "Turned off soon" } }));
      const made = await json<{ id: string; url: string }>(alice.request("/api/shares", { method: "POST", body: { type: "list", id: list.id } }));
      await alice.request(`/api/shares/${made.id}`, { method: "DELETE" });
      const res = await page(made.url);
      expect(res.status).toBe(404);
      const html = await res.text();
      expect(meta(html, "og:title")).toBe("Homefarer");
      expect(html).not.toContain("Turned off soon");
      expect((await app.request("/s/<script>")).status).toBe(404);
    });
  });
});
