import { describe, expect, it } from "vitest";

import { matchMotif, STENCIL_LIBRARY, stencilCoverage, type MotifShape } from "../src/stencil-motifs";

/** Every coordinate a shape reaches, for the size check. */
function extent(shape: MotifShape): number {
  switch (shape.tag) {
    case "circle":
      return Math.max(Math.abs(shape.cx) + shape.r, Math.abs(shape.cy) + shape.r);
    case "ellipse":
      return Math.max(Math.abs(shape.cx) + shape.rx, Math.abs(shape.cy) + shape.ry);
    case "rect":
      return Math.max(Math.abs(shape.x), Math.abs(shape.x + shape.width), Math.abs(shape.y), Math.abs(shape.y + shape.height));
    case "path":
      return Math.max(...(shape.d.match(/-?\d+(\.\d+)?/g) ?? ["0"]).map((n) => Math.abs(Number(n))));
  }
}

describe("stencil library", () => {
  it("has unique ids and lower-case words", () => {
    const ids = STENCIL_LIBRARY.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const m of STENCIL_LIBRARY) for (const w of m.words) expect(w, m.id).toBe(w.toLowerCase().trim());
  });

  it.each(STENCIL_LIBRARY.map((m) => [m.id, m] as const))("draws %s within the tile, with absolute paths", (_id, m) => {
    expect(m.shapes.length).toBeGreaterThan(0);
    for (const shape of m.shapes) {
      expect(extent(shape)).toBeLessThanOrEqual(21);
      if (shape.tag === "path") expect(shape.d, "relative path commands").not.toMatch(/[a-y]/);
    }
  });

  it.each(STENCIL_LIBRARY.map((m) => [m.id, m] as const))("picks %s for each of its own words", (_id, m) => {
    for (const w of m.words) {
      const word = w.replace(/\*$/, "o");
      expect(matchMotif(`200 g ${word}`)?.motif, w).toBe(m.id);
    }
  });

  it("keeps the broad catch-alls after every specific motif", () => {
    const firstFallback = STENCIL_LIBRARY.findIndex((m) => "fallback" in m && m.fallback);
    expect(STENCIL_LIBRARY.slice(firstFallback).every((m) => "fallback" in m && m.fallback)).toBe(true);
  });
});

describe("matching ingredients", () => {
  it.each([
    ["4 ripe tomatoes", "tomato", false],
    ["2 cloves garlic", "garlic", false],
    ["a handful of strawberries", "strawberry", false],
    ["peaches", "peach", false],
    ["a bowl of cherries", "fruit", true],
    ["frozen peas", "pea", false],
    ["500 ml chicken stock", "stock", false],
    ["2 chicken thighs", "poultry", false],
    ["500 g beef mince", "steak", false],
    ["250 g mince", "meat", true],
    ["black pepper", "salt", false],
    ["2 red peppers", "bellpepper", false],
    ["red pepper flakes", "chili", false],
    ["anchovy fillets", "fish", false],
    ["double cream", "dairy", true],
    ["sour cream", "yogurt", false],
    ["1 head broccoli", "broccoli", false],
    ["1 turnip", "veg", true],
    ["extra virgin olive oil", "oil", false],
    ["pitted olives", "olive", false],
    ["2 spring onions", "leek", false],
    ["peanut butter", "peanut", false],
    ["unsalted butter", "butter", false],
    ["egg noodles", "noodles", false],
    ["rice vinegar", "oil", false],
    ["basmati rice", "rice", false],
    ["toasted sesame seeds", "seed", false],
    ["pumpkin seeds", "seed", false],
    ["butternut squash", "pumpkin", false],
    ["coconut milk", "coconut", false],
    ["plain flour", "flour", false],
    ["corn tortillas", "flatbread", false],
    ["sugar snap peas", "pea", false],
    ["dry white wine", "wine", false],
  ] as const)("%s -> %s", (name, motif, fallback) => {
    expect(matchMotif(name)).toEqual({ motif, fallback });
  });

  it("matches whole words, not parts of them", () => {
    expect(matchMotif("buttermilk")?.motif).toBe("dairy");
    expect(matchMotif("eggplant")?.motif).toBe("eggplant");
    expect(matchMotif("pineapple")?.motif).toBe("pineapple");
    expect(matchMotif("nutmeg")?.motif).toBe("spice");
    expect(matchMotif("watercress")?.motif).toBe("leaf");
    expect(matchMotif("xanthan gum")).toBeNull();
  });
});

describe("coverage report", () => {
  it("lists what's missing and what only gets a catch-all, most common first", () => {
    const report = stencilCoverage(["Agar", "agar ", "spaghetti", "turnip", "Xanthan gum", "turnip", "turnip"]);
    expect(report.total).toBe(7);
    expect(report.unmatched).toEqual([
      { name: "agar", count: 2 },
      { name: "xanthan gum", count: 1 },
    ]);
    expect(report.fallback).toEqual([{ name: "turnip", count: 3, motif: "veg" }]);
    expect(report.byMotif).toEqual({ pasta: 1, veg: 3 });
  });
});
