import { describe, expect, it } from "vitest";

import {
  autoChapters, backCoverArt, chapterBandArt, COOKBOOK_COVERS, COOKBOOK_PALETTES, cookbookCoverArt, cookbookRequestSchema,
  defaultAvatar, defaultCookbookTitle, householdCast, LEFTOVER_CHAPTER, settleChapters, type ChapterRecipe,
} from "../src";

const r = (id: string, title: string, tags: string[] = []): ChapterRecipe => ({ id, title, tags });

const book = [
  r("1", "Saturday pancakes", ["kids cook"]),
  r("2", "Pea and mint soup", ["vegetarian"]),
  r("3", "Weeknight tomato pasta", ["quick", "vegetarian"]),
  r("4", "Apple pie", ["dessert"]),
  r("5", "Chicken pie"),
  r("6", "Fresh lemonade"),
  r("7", "Banana bread", ["breakfast", "baking"]),
];

describe("cookbook chapters by kind of dish", () => {
  const chapters = autoChapters(book, "meal");
  const where = (id: string) => chapters.find((c) => c.recipeIds.includes(id))?.title;

  it("reads the title, and lets a tag decide first", () => {
    expect(where("1")).toBe("Breakfast & brunch");
    expect(where("2")).toBe("Soups & salads");
    expect(where("4")).toBe("Baking & desserts");
    expect(where("5")).toBe("Mains");
    expect(where("6")).toBe("Drinks");
    // Tagged breakfast and baking: the first course in the book wins.
    expect(where("7")).toBe("Breakfast & brunch");
    // Nothing tells: a main.
    expect(where("3")).toBe("Mains");
  });

  it("keeps the courses in book order, leaves out empty ones, and sorts recipes A to Z", () => {
    expect(chapters.map((c) => c.title)).toEqual(["Breakfast & brunch", "Soups & salads", "Mains", "Baking & desserts", "Drinks"]);
    expect(chapters.find((c) => c.title === "Breakfast & brunch")!.recipeIds).toEqual(["7", "1"]);
  });
});

describe("cookbook chapters by tag", () => {
  it("makes the biggest tag a chapter first, and gathers the rest", () => {
    const chapters = autoChapters(book, "tags");
    expect(chapters[0]).toEqual({ title: "Vegetarian", recipeIds: ["2", "3"] });
    expect(chapters.at(-1)!.title).toBe(LEFTOVER_CHAPTER);
    expect(chapters.flatMap((c) => c.recipeIds).sort()).toEqual(["1", "2", "3", "4", "5", "6", "7"]);
  });

  it("skips a tag every recipe has", () => {
    const all = [r("a", "A", ["family", "soup"]), r("b", "B", ["family", "soup"]), r("c", "C", ["family"])];
    expect(autoChapters(all, "tags").map((c) => c.title)).toEqual(["Soup", LEFTOVER_CHAPTER]);
  });

  it("is one run of recipes with no chapters", () => {
    expect(autoChapters(book, "none")).toEqual([{ title: "Recipes", recipeIds: ["4", "7", "5", "6", "2", "1", "3"] }]);
  });
});

describe("custom chapters", () => {
  it("drops unknown and repeated recipes and empty chapters, and keeps the rest at the end", () => {
    const plan = settleChapters(
      [
        { title: " Sunday ", recipeIds: ["1", "1", "x"] },
        { title: "Empty", recipeIds: [] },
        { title: "", recipeIds: ["4", "1"] },
      ],
      book,
    );
    expect(plan[0]).toEqual({ title: "Sunday", recipeIds: ["1"] });
    expect(plan[1]).toEqual({ title: "Chapter 2", recipeIds: ["4"] });
    expect(plan[2]!.title).toBe(LEFTOVER_CHAPTER);
    expect(plan[2]!.recipeIds).toHaveLength(5);
  });
});

describe("the cookbook request", () => {
  it("defaults to the stove cover, Field colors and chapters by meal", () => {
    expect(cookbookRequestSchema.parse({})).toMatchObject({ cover: "stove", palette: "field", chapters: "meal" });
    expect(cookbookRequestSchema.safeParse({ cover: "poster" }).success).toBe(false);
  });

  it("names the book after the household", () => {
    expect(defaultCookbookTitle("Field family")).toBe("The Field family cookbook");
    expect(defaultCookbookTitle("The Fields")).toBe("The Fields' cookbook");
    expect(defaultCookbookTitle(null)).toBe("Our cookbook");
  });
});

describe("cookbook art", () => {
  const cast = householdCast(
    [
      { userId: "robin", name: "Robin", role: "owner", avatar: null },
      { userId: "sam", name: "Sam", role: "adult", avatar: null },
      { userId: "alex", name: "Alex", role: "child", avatar: null },
    ],
    [{ id: "biscuit", name: "Biscuit", avatar: defaultAvatar("dog", "biscuit") }],
  );
  const ingredients = [["garlic", "onion", "tomatoes"], ["lemons", "sugar"]];

  it("draws every cover in every palette, the same way each time", () => {
    for (const cover of COOKBOOK_COVERS) {
      for (const palette of COOKBOOK_PALETTES) {
        const art = cookbookCoverArt({ cover, palette, cast, ingredients, seed: "home" });
        expect(art.nodes.length).toBeGreaterThan(50);
        expect(JSON.stringify(cookbookCoverArt({ cover, palette, cast, ingredients, seed: "home" }).nodes)).toBe(JSON.stringify(art.nodes));
      }
    }
  });

  it("puts everyone round the table and in the portrait, and nobody in the wreath", () => {
    const names = (cover: (typeof COOKBOOK_COVERS)[number]) => cookbookCoverArt({ cover, palette: "field", cast, ingredients, seed: "home" }).names;
    expect(names("table").sort()).toEqual(["Alex", "Biscuit", "Robin", "Sam"]);
    expect(names("portrait").sort()).toEqual(["Alex", "Biscuit", "Robin", "Sam"]);
    expect(names("wreath")).toEqual([]);
    expect(cookbookCoverArt({ cover: "portrait", palette: "field", cast, ingredients, seed: "home" }).plaque).not.toBeNull();
  });

  it("copes with an empty household", () => {
    for (const cover of COOKBOOK_COVERS) {
      expect(cookbookCoverArt({ cover, palette: "night", cast: [], ingredients: [], seed: "x" }).names).toEqual([]);
    }
    expect(backCoverArt({ palette: "clay", cast: [], ingredients: [], seed: "x" }).names).toEqual([]);
    expect(chapterBandArt({ palette: "sage", width: 595, height: 400, cast: [], ingredients: [], seed: "x", index: 2 }).names).toEqual([]);
  });

  it("shows everyone on the back cover, even a big household", () => {
    const big = householdCast(Array.from({ length: 9 }, (_, i) => ({ userId: `p${i}`, name: `P${i}`, avatar: null })));
    expect(backCoverArt({ palette: "field", cast: big, ingredients, seed: "x" }).names).toHaveLength(9);
  });
});
