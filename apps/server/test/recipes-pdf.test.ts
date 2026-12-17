import PDFDocument from "pdfkit";
import { describe, expect, it } from "vitest";

import { recipeFromText } from "../src/recipes/from-text";
import { pdfText, readingOrder } from "../src/recipes/pdf-text";

/**
 * A two-column recipe card, drawn the way design tools write them: every
 * heading first, then the method, then the ingredient lists, with each bullet
 * drawn after its line and each step number after its step. Reading the text
 * in drawing order puts all the ingredients after the method.
 */
function recipeCard(): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 0 });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(new Uint8Array(Buffer.concat(chunks))));
    doc.on("error", reject);
    const at = (text: string, x: number, y: number, size = 9) => doc.fontSize(size).text(text, x, y, { lineBreak: false });

    at("Cheesy Bacon & Turkey Meatballs", 52, 60, 20);
    at("Italian-spiced turkey meatballs with crispy bacon, simmered in a rustic tomato sauce.", 52, 90, 10);
    at("PREP TIME", 96, 130);
    at("15 mins", 99, 144);
    at("COOK TIME", 214, 130);
    at("30 mins", 219, 144);
    at("YIELD", 465, 130);
    at("4 Servings", 451, 144);
    at("INGREDIENTS", 52, 180, 12);
    at("THE BACON BASE", 63, 210);
    at("TURKEY MEATBALLS", 63, 250);
    at("RUSTIC TOMATO SAUCE", 63, 320);
    at("INSTRUCTIONS", 270, 180, 12);
    at("CHEF'S TIP", 283, 420);
    at("Let them rest for 5 minutes before serving.", 283, 434);
    const steps = [
      ["Render the Bacon: Cook the chopped bacon until crisp.", "Keep the fat in the skillet."],
      ["Form the Meatballs: Combine the turkey, onion and half", "the bacon. Roll into 12 meatballs."],
      ["Build the Sauce: Soften the pepper, then add the tomatoes."],
    ];
    steps.forEach((lines, n) => {
      lines.forEach((l, i) => at(l, 294, 210 + n * 60 + i * 14));
      at(String(n + 1), 276, 211 + n * 60, 8);
    });
    const lists: [number, string[]][] = [
      [226, ["4 strips bacon, chopped"]],
      [266, ["680 g ground turkey", "1/2 medium yellow onion, finely minced", "3/4 tsp salt & 1/2 tsp black pepper"]],
      [336, ["2 bell peppers, diced", "1 can (800 g / 28 oz) diced tomatoes"]],
    ];
    for (const [top, items] of lists) {
      items.forEach((item, i) => {
        at(item, 72, top + i * 17);
        at("•", 63, top + i * 17);
      });
    }
    at("Cheesy Bacon & Turkey Meatball Recipe", 52, 800, 8);
    at("Page 1 of 1", 500, 800, 8);
    doc.end();
  });
}

describe("PDF text", () => {
  it("reads a two-column recipe card in reading order", async () => {
    const text = await pdfText(await recipeCard());
    const lines = text.split("\n");
    expect(lines.slice(0, 2)).toEqual(["Cheesy Bacon & Turkey Meatballs", expect.stringContaining("Italian-spiced")]);
    expect(lines.slice(lines.indexOf("INGREDIENTS"), lines.indexOf("INSTRUCTIONS"))).toEqual([
      "INGREDIENTS",
      "THE BACON BASE",
      "• 4 strips bacon, chopped",
      "TURKEY MEATBALLS",
      "• 680 g ground turkey",
      "• 1/2 medium yellow onion, finely minced",
      "• 3/4 tsp salt & 1/2 tsp black pepper",
      "RUSTIC TOMATO SAUCE",
      "• 2 bell peppers, diced",
      "• 1 can (800 g / 28 oz) diced tomatoes",
    ]);
    const after = lines.slice(lines.indexOf("INSTRUCTIONS") + 1);
    expect(after.slice(0, 3)).toEqual(["1", "Render the Bacon: Cook the chopped bacon until crisp.", "Keep the fat in the skillet."]);
    expect(after.indexOf("CHEF'S TIP")).toBeGreaterThan(after.indexOf("3"));
  });

  it("joins runs on one line, adding spaces only at gaps", () => {
    const run = (str: string, x: number, width: number) => ({ str, x, y: 100, width, size: 9 });
    // "fi" ligatures split a word into runs that touch; words are a few points apart.
    expect(readingOrder([run("red pepper", 72, 45), run("fl", 119, 5), run("akes", 124, 20), run("•", 63, 3)])).toEqual([
      "• red pepper flakes",
    ]);
  });

  it("keeps a single column in order", () => {
    const line = (str: string, y: number) => ({ str, x: 56, y, width: str.length * 5, size: 10 });
    expect(readingOrder([line("Ingredients", 700), line("• 400 g spaghetti", 686), line("Method", 660), line("1. Boil.", 646)])).toEqual([
      "Ingredients",
      "• 400 g spaghetti",
      "Method",
      "1. Boil.",
    ]);
  });
});

describe("recipe from a recipe card PDF", () => {
  it("keeps the ingredients under their groups, with real prep steps", async () => {
    const r = recipeFromText(await pdfText(await recipeCard()))!;
    expect(r.title).toBe("Cheesy Bacon & Turkey Meatballs");
    expect(r).toMatchObject({ servings: 4, prepMinutes: 15, cookMinutes: 30 });
    expect(r.ingredients.map((i) => [i.group, i.quantity, i.unit, i.name])).toEqual([
      ["The bacon base", 4, "piece", "strips bacon"],
      ["Turkey meatballs", 680, "g", "ground turkey"],
      ["Turkey meatballs", 0.5, "piece", "medium yellow onion"],
      ["Turkey meatballs", 0.75, "tsp", "salt"],
      ["Turkey meatballs", 0.5, "tsp", "black pepper"],
      ["Rustic tomato sauce", 2, "piece", "bell peppers"],
      ["Rustic tomato sauce", 1, null, "can (800 g / 28 oz) diced tomatoes"],
    ]);
    expect(r.prepSteps).toEqual([
      "4 strips bacon: chopped.",
      "½ medium yellow onion: finely minced.",
      "2 bell peppers: diced.",
      "Turkey meatballs: measure out 680 g ground turkey, ¾ tsp salt, ½ tsp black pepper.",
      "Rustic tomato sauce: measure out 1 can (800 g / 28 oz) diced tomatoes.",
    ]);
    expect(r.steps).toEqual([
      "Render the Bacon: Cook the chopped bacon until crisp. Keep the fat in the skillet.",
      "Form the Meatballs: Combine the turkey, onion and half the bacon. Roll into 12 meatballs.",
      "Build the Sauce: Soften the pepper, then add the tomatoes.",
    ]);
    // The intro and the tip go in the description; the page footer goes nowhere.
    expect(r.description).toBe(
      "Italian-spiced turkey meatballs with crispy bacon, simmered in a rustic tomato sauce.\n\nChef's tip: Let them rest for 5 minutes before serving.",
    );
  });
});
