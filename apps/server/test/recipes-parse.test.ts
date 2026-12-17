import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isoMinutes, recipeFromHtml } from "../src/recipes/schema-org";
import { isPublicAddress } from "../src/recipes/safe-fetch";

const html = readFileSync(new URL("./fixtures/recipe-page.html", import.meta.url), "utf8");

describe("recipeFromHtml", () => {
  const r = recipeFromHtml(html, "https://example.com/pasta")!;

  it("reads the basics", () => {
    expect(r.title).toBe("Weeknight Tomato Pasta & Basil");
    expect(r.description).toBe("Quick and cosy.");
    expect(r.servings).toBe(4);
    expect(r.prepMinutes).toBe(10);
    expect(r.cookMinutes).toBe(25);
    expect(r.imageUrl).toBe("https://example.com/pasta.jpg");
    expect(r.tags).toEqual(["dinner", "italian", "pasta", "quick", "vegetarian"]);
  });

  it("splits ingredient lines into amounts and names", () => {
    expect(r.ingredients[0]).toEqual({ quantity: 400, unit: "g", name: "spaghetti", note: null, group: null });
    expect(r.ingredients[4]).toMatchObject({ quantity: 1.5, unit: "cup", name: "passata" });
  });

  it("flattens instruction sections into steps", () => {
    expect(r.steps).toEqual([
      "Heat the oil and soften the onion.",
      "Add the garlic, then the passata. Simmer 15 minutes.",
      "Cook the spaghetti and toss with the sauce.",
    ]);
  });

  it("puts the prep first, as mise en place", () => {
    expect(r.prepSteps).toEqual([
      "1 large onion: finely chopped.",
      "3 cloves garlic: minced.",
      "Measure out 400 g spaghetti, 2 tbsp olive oil, 1½ cup passata, Salt to taste.",
    ]);
  });

  it("returns null for a page without recipe data", () => {
    expect(recipeFromHtml("<html><body>no recipe</body></html>", "https://example.com")).toBeNull();
  });
});

describe("isoMinutes", () => {
  it.each([["PT1H30M", 90], ["PT45M", 45], ["P0DT2H", 120], ["nonsense", null], ["PT0M", null]])("%s", (v, m) => {
    expect(isoMinutes(v)).toBe(m);
  });
});

describe("isPublicAddress", () => {
  it.each([
    ["8.8.8.8", true], ["1.1.1.1", true], ["2606:4700:4700::1111", true],
    ["127.0.0.1", false], ["10.1.2.3", false], ["192.168.1.10", false], ["172.20.0.5", false],
    ["169.254.169.254", false], ["100.100.1.1", false], ["::1", false], ["fd00::1", false], ["fe80::1", false],
    ["::ffff:127.0.0.1", false], ["0.0.0.0", false], ["not-an-ip", false],
  ])("%s -> %s", (ip, ok) => {
    expect(isPublicAddress(ip)).toBe(ok);
  });
});
