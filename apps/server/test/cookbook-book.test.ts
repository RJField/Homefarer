import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { setAi } from "../src/ai/current";
import { cookbookPdf } from "../src/recipes/cookbook-book";
import { fakeAi, household, signUp, type TestUser } from "./helpers";

/** The parts of a PDF this test reads: its pages and its bookmarks, which PDFKit writes as plain text. */
function read(pdf: ArrayBuffer) {
  const text = new TextDecoder("latin1").decode(new Uint8Array(pdf));
  return {
    pages: (text.match(/\/Type \/Page\b(?!s)/g) ?? []).length,
    bookmarks: [...text.matchAll(/\/Title \(([^)]*)\)/g)].map((m) => m[1]!),
    head: text.slice(0, 5),
  };
}

const recipe = (title: string, tags: string[], extra: object = {}) => ({
  title,
  tags,
  servings: 4,
  ingredients: [{ quantity: 2, unit: "piece", name: "onions" }, { quantity: 1, unit: "tbsp", name: "olive oil" }],
  prepSteps: ["Chop the onions."],
  steps: ["Fry the onions.", "Serve."],
  ...extra,
});

let robin: TestUser, sam: TestUser;
let home: string;
const ids: Record<string, string> = {};

beforeAll(async () => {
  [robin, sam] = await Promise.all([signUp("Robin"), signUp("Sam")]);
  home = await household([[robin, "owner"], [sam, "adult"]]);
  await robin.request("/api/pets", { method: "POST", body: { householdId: home, name: "Biscuit" } });
  const shared = { householdId: home, visibility: "household" };
  for (const [key, body] of [
    ["pancakes", recipe("Saturday pancakes", ["breakfast"], shared)],
    ["soup", recipe("Pea soup", [], shared)],
    ["pasta", recipe("Tomato pasta", ["quick"], shared)],
    ["secret", recipe("Grandma's secret cake", ["dessert"])],
  ] as const) {
    const res = await robin.request("/api/recipes", { method: "POST", body });
    ids[key] = ((await res.json()) as { id: string }).id;
  }
});
afterEach(() => setAi(null));

async function book(who: TestUser, body: unknown) {
  const res = await who.request("/api/recipes/cookbook", { method: "POST", body });
  return { res, pdf: res.ok ? read(await res.arrayBuffer()) : null };
}

describe("the cookbook PDF", () => {
  it("binds every recipe into one book: cover, by, contents, a page per chapter and recipe, back cover", async () => {
    const { res, pdf } = await book(robin, {});
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
    expect(res.headers.get("content-disposition")).toMatch(/homefarer-cookbook-.*\.pdf/);
    expect(pdf!.head).toBe("%PDF-");
    // Breakfast, Soups, Mains, Desserts: four chapters of one recipe each.
    expect(pdf!.bookmarks).toEqual(expect.arrayContaining(["By", "Breakfast & brunch", "Saturday pancakes", "Soups & salads", "Pea soup", "Mains", "Tomato pasta", "Baking & desserts", "Grandma's secret cake"]));
    expect(pdf!.pages).toBe(1 + 1 + 1 + 4 + 4 + 1);
  });

  it("only has what the person can see", async () => {
    const { pdf } = await book(sam, { chapters: "none" });
    expect(pdf!.bookmarks).not.toContain("Grandma's secret cake");
    // No chapters: no chapter pages.
    expect(pdf!.pages).toBe(1 + 1 + 1 + 3 + 1);
    const { res } = await book(sam, { ids: [ids.secret] });
    expect(res.status).toBe(404);
  });

  it("follows chapters the person laid out, and keeps anything they left out", async () => {
    const { pdf } = await book(robin, {
      ids: [ids.pancakes, ids.soup],
      chapters: "custom",
      plan: [{ title: "Sunday best", recipeIds: [ids.soup, ids.pancakes, ids.pasta] }],
      cover: "portrait",
      palette: "night",
      title: "Our kitchen",
    });
    expect(pdf!.bookmarks).toEqual(expect.arrayContaining(["Sunday best", "Pea soup", "Saturday pancakes", "Tomato pasta"]));
    expect(pdf!.pages).toBe(1 + 1 + 1 + 1 + 3 + 1);
  });

  it("turns down a custom book without chapters, and covers it doesn't have", async () => {
    expect((await book(robin, { chapters: "custom" })).res.status).toBe(400);
    expect((await book(robin, { cover: "poster" })).res.status).toBe(400);
  });

  it("draws every cover", async () => {
    for (const cover of ["stove", "table", "portrait", "wreath"]) {
      const { res } = await book(robin, { cover, ids: [ids.pasta] });
      expect(res.status).toBe(200);
    }
  });
});

describe("calories in the cookbook", () => {
  it("estimates each recipe, and copes with units and foods it doesn't know", async () => {
    const r = (title: string, ingredients: { quantity: number | null; unit: string | null; name: string }[]) => ({
      title, description: null, servings: 2, prepMinutes: null, cookMinutes: null, tags: [], sourceUrl: null, prepSteps: [], steps: ["Cook."],
      ingredients: ingredients.map((i) => ({ ...i, note: null, group: null })),
    });
    const pdf = await cookbookPdf({
      title: "Test", cover: "stove", palette: "field", chaptered: false, seed: "x",
      family: { householdName: null, cast: [] },
      chapters: [{ title: "Recipes", recipes: [
        r("Porridge", [{ quantity: 80, unit: "g", name: "oats" }, { quantity: 250, unit: "ml", name: "milk" }]),
        r("Mystery", [{ quantity: 2, unit: "handful", name: "moon dust" }]),
        r("Nothing", []),
      ] }],
    });
    expect(new TextDecoder().decode(pdf.slice(0, 5))).toBe("%PDF-");
  });
});

describe("cookbook chapter ideas", () => {
  async function ideas(who: TestUser, body: unknown = {}) {
    const res = await who.request("/api/recipes/cookbook/chapters", { method: "POST", body });
    return (await res.json()) as { chapters: { title: string; recipeIds: string[] }[]; suggestedWith: string };
  }

  it("sorts by kind of dish without AI", async () => {
    const body = await ideas(sam);
    expect(body.suggestedWith).toBe("rules");
    expect(body.chapters.map((c) => c.title)).toEqual(["Breakfast & brunch", "Soups & salads", "Mains"]);
  });

  it("asks the AI with titles, tags and ingredients only, and checks its answer", async () => {
    let asked = "";
    setAi(
      fakeAi(async (text) => {
        asked = text;
        return { chapters: [{ title: "Slow mornings", recipes: [2, 2, 99] }, { title: "Everyday", recipes: [1] }] };
      }),
    );
    const body = await ideas(sam);
    expect(body.suggestedWith).toBe("ai");
    expect(asked).toContain("Saturday pancakes [breakfast] (onions, olive oil)");
    expect(asked).not.toContain("Robin");
    // Sorted A to Z: 1 is Pea soup, 2 Saturday pancakes. Tomato pasta wasn't placed, so it's kept at the end.
    expect(body.chapters).toEqual([
      { title: "Slow mornings", recipeIds: [ids.pancakes] },
      { title: "Everyday", recipeIds: [ids.soup] },
      { title: "Everything else", recipeIds: [ids.pasta] },
    ]);
  });

  it("falls back to the rules when the AI fails", async () => {
    setAi(fakeAi(async () => ({ nope: true })));
    expect((await ideas(sam)).suggestedWith).toBe("rules");
  });
});
