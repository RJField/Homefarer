import { beforeAll, describe, expect, it } from "vitest";
import { household, signUp, type TestUser } from "./helpers";

let alice: TestUser, bob: TestUser, outsider: TestUser, home: string;

beforeAll(async () => {
  [alice, bob, outsider] = await Promise.all([signUp("alice"), signUp("bob"), signUp("eve")]);
  home = await household([[alice, "owner"], [bob, "adult"]]);
});

const pasta = {
  title: "Tomato pasta",
  servings: 4,
  ingredients: [
    { quantity: 400, unit: "g", name: "spaghetti" },
    { quantity: 1, unit: "piece", name: "onion", note: "finely chopped" },
    { quantity: 200, unit: "g", name: "butter" },
    { name: "salt" },
  ],
  prepSteps: ["1 onion: finely chopped."],
  steps: ["Cook the pasta."],
};

async function json<T>(res: Promise<Response>): Promise<T> {
  return (await (await res).json()) as T;
}

describe("recipes", () => {
  it("keeps a new recipe private, then shares it with the household", async () => {
    const r = await json<{ id: string }>(alice.request("/api/recipes", { method: "POST", body: pasta }));
    expect((await bob.request(`/api/recipes/${r.id}`)).status).toBe(404);

    await alice.request(`/api/recipes/${r.id}/sharing`, { method: "PUT", body: { householdId: home, visibility: "household" } });
    const seen = await json<{ title: string; ingredients: unknown[]; prepSteps: string[] }>(bob.request(`/api/recipes/${r.id}`));
    expect(seen.title).toBe("Tomato pasta");
    expect(seen.ingredients).toHaveLength(4);
    expect(seen.prepSteps).toEqual(["1 onion: finely chopped."]);
    expect((await outsider.request(`/api/recipes/${r.id}`)).status).toBe(404);
  });

  it("lists ingredient names and descriptions for search, only on recipes the viewer can see", async () => {
    const r = await json<{ id: string }>(
      alice.request("/api/recipes", { method: "POST", body: { ...pasta, title: "Garden pasta", description: "Quick weeknight dinner." } }),
    );
    type Row = { id: string; ingredients: string[]; description: string | null };
    const mine = (await json<Row[]>(alice.request("/api/recipes"))).find((x) => x.id === r.id);
    expect(mine?.ingredients).toEqual(["spaghetti", "onion", "butter", "salt"]);
    expect(mine?.description).toBe("Quick weeknight dinner.");
    // Private until shared: nobody else's list carries it, ingredients included.
    expect((await json<Row[]>(bob.request("/api/recipes"))).some((x) => x.id === r.id)).toBe(false);

    await alice.request(`/api/recipes/${r.id}/sharing`, { method: "PUT", body: { householdId: home, visibility: "household" } });
    expect((await json<Row[]>(bob.request("/api/recipes"))).find((x) => x.id === r.id)?.ingredients).toContain("spaghetti");
    expect((await json<Row[]>(outsider.request("/api/recipes"))).some((x) => x.id === r.id)).toBe(false);
  });

  it("keeps ingredient order through an edit", async () => {
    const r = await json<{ id: string }>(alice.request("/api/recipes", { method: "POST", body: pasta }));
    const edited = await json<{ ingredients: { name: string }[] }>(
      alice.request(`/api/recipes/${r.id}`, {
        method: "PUT",
        body: { ...pasta, ingredients: [...pasta.ingredients].reverse() },
      }),
    );
    expect(edited.ingredients.map((i) => i.name)).toEqual(["salt", "butter", "onion", "spaghetti"]);
  });

  it("adds ingredients to a list, scaled and merged with what's there", async () => {
    const r = await json<{ id: string }>(alice.request("/api/recipes", { method: "POST", body: pasta }));
    const list = await json<{ id: string }>(alice.request("/api/lists", { method: "POST", body: { name: "Shop" } }));
    await alice.request(`/api/lists/${list.id}/items`, { method: "POST", body: { text: "Butter", quantity: 0.5, unit: "kg" } });

    const result = await json<{ added: number; merged: number }>(
      alice.request(`/api/recipes/${r.id}/to-list`, { method: "POST", body: { listId: list.id, servings: 6, skip: [3] } }),
    );
    expect(result).toEqual({ added: 2, merged: 1 });

    const items = (await json<{ items: { text: string; quantity: number | null; unit: string | null }[] }>(
      alice.request(`/api/lists/${list.id}`),
    )).items;
    expect(items.find((i) => i.text === "Butter")).toMatchObject({ quantity: 800, unit: "g" });
    expect(items.find((i) => i.text === "spaghetti")).toMatchObject({ quantity: 600, unit: "g" });
    expect(items.find((i) => i.text === "onion")).toMatchObject({ quantity: 2, unit: "piece" }); // 1.5 rounded up
    expect(items.find((i) => i.text === "salt")).toBeUndefined();
  });

  it("won't add to a list the person can't see", async () => {
    const r = await json<{ id: string }>(bob.request("/api/recipes", { method: "POST", body: pasta }));
    const privateList = await json<{ id: string }>(alice.request("/api/lists", { method: "POST", body: { name: "Mine" } }));
    const res = await bob.request(`/api/recipes/${r.id}/to-list`, {
      method: "POST",
      body: { listId: privateList.id, servings: 2 },
    });
    expect(res.status).toBe(404);
  });

  it("refuses to import from the server's own network", async () => {
    for (const url of ["http://localhost:3000/", "http://127.0.0.1/", "http://169.254.169.254/latest/meta-data", "file:///etc/passwd"]) {
      const res = await alice.request("/api/recipes/import/url", { method: "POST", body: { url } });
      expect(res.status, url).toBeGreaterThanOrEqual(400);
      expect(res.status, url).toBeLessThan(500);
    }
  });
});

describe("cookbook export", () => {
  it("zips one PDF per visible recipe, and only those", async () => {
    const carol = await signUp("carol");
    const mine = await json<{ id: string }>(carol.request("/api/recipes", { method: "POST", body: { ...pasta, title: "Pasta ⅓" } }));
    await json(carol.request("/api/recipes", { method: "POST", body: { ...pasta, title: "Soup" } }));
    const notMine = await json<{ id: string }>(alice.request("/api/recipes", { method: "POST", body: { ...pasta, title: "Secret" } }));

    const all = await carol.request("/api/recipes/export");
    expect(all.headers.get("content-type")).toBe("application/zip");
    const { unzipSync } = await import("fflate");
    const files = unzipSync(new Uint8Array(await all.arrayBuffer()));
    expect(Object.keys(files).sort()).toEqual(["cookbook/pasta-1-3.pdf", "cookbook/soup.pdf"]);
    expect(new TextDecoder().decode(files["cookbook/soup.pdf"]!.slice(0, 5))).toBe("%PDF-");

    const picked = await carol.request(`/api/recipes/export?ids=${mine.id},${notMine.id}`);
    expect(Object.keys(unzipSync(new Uint8Array(await picked.arrayBuffer())))).toEqual(["cookbook/pasta-1-3.pdf"]);
  });
});
