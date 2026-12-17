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

/**
 * A recipe page printed from a recipe site in a browser: the method as
 * paragraphs with no heading on the left, a table of facts under it, the
 * ingredients on the right with their amounts in a column of their own, and
 * the browser's header and footer.
 */
function printedPage(): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 0 });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(new Uint8Array(Buffer.concat(chunks))));
    doc.on("error", reject);
    const at = (text: string, x: number, y: number, size = 9) => doc.fontSize(size).text(text, x, y, { lineBreak: false });

    at("Zutaten für 4 Portionen:", 352, 300, 11);
    const ingredients: [string, string][] = [["4", "Äpfel, am besten Boskoop"], ["50 g", "Rosinen"], ["2 EL", "Speisestärke"], ["", "Margarine für die Form und für"], ["", "die Äpfel"], ["½ Liter", "Milch"]];
    ingredients.forEach(([amount, name], i) => {
      if (amount) at(amount, 408 - doc.fontSize(9).widthOfString(amount), 330 + i * 21);
      at(name, 415, 330 + i * 21 - (i === 4 ? 8 : 0));
    });
    at("Bratäpfel", 72, 140, 17);
    at("Die Äpfel waschen und das Kerngehäuse herausstechen. Rosinen mit einem", 72, 165, 10);
    at("Teelöffel in die Äpfel geben. Die Äpfel in eine Form setzen.", 72, 178, 10);
    at("Im vorgeheizten Backofen bei 200 °C etwa 25 Minuten backen, bis sie weich sind.", 72, 205, 10);
    at("Arbeitszeit", 74, 260, 10);
    at("ca. 40 Minuten", 156, 260, 10);
    at("Koch-/Backzeit", 74, 276, 10);
    at("ca. 35 Minuten", 156, 276, 10);
    at("Rezept von: jemand", 352, 480, 11);
    at("Rezept: Bratäpfel von jemand", 0, 10, 10);
    at("https://example.com/rezepte/bratapfel", 319, 10, 10);
    at("1 of 1", 0, 830, 10);
    at("24/12/2025, 1:59 pm", 480, 830, 10);
    doc.end();
  });
}

describe("PDF text", () => {
  it("reads a two-column recipe card in reading order", async () => {
    const text = await pdfText(await recipeCard());
    const lines = text.split("\n").filter(Boolean);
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

  it("fills in ligatures that have no text behind them", () => {
    const run = (str: string, x: number, width: number) => ({ str, x, y: 100, width, size: 10 });
    expect(readingOrder([run("Teelö", 72, 24), run("\uFFFD", 96, 6), run("el, Umlu", 102, 36), run("\uFFFD", 138, 6), run(" 175 °C", 144, 30)])).toEqual([
      "Teelöffel, Umluft 175 °C",
    ]);
  });

  it("keeps a single column in order", () => {
    const line = (str: string, y: number) => ({ str, x: 56, y, width: str.length * 5, size: 10 });
    expect(readingOrder([line("Ingredients", 700), line("• 400 g spaghetti", 686), line("Method", 660), line("1. Boil.", 646)])).toEqual([
      "Ingredients",
      "• 400 g spaghetti",
      "",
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
      ["The bacon base", 4, null, "strips bacon"],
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

describe("recipe from a printed recipe page", () => {
  it("takes the paragraphs beside the ingredients as the method", async () => {
    const r = recipeFromText(await pdfText(await printedPage()))!
    expect(r).toMatchObject({ title: "Bratäpfel", servings: 4, prepMinutes: 40, cookMinutes: 35, description: null });
    expect(r.ingredients.map((i) => [i.quantity, i.unit, i.name])).toEqual([
      [4, "piece", "Äpfel"],
      [50, "g", "Rosinen"],
      [2, "tbsp", "Speisestärke"],
      [null, null, "Margarine für die Form und für die Äpfel"],
      [0.5, "l", "Milch"],
    ]);
    expect(r.steps).toEqual([
      "Die Äpfel waschen und das Kerngehäuse herausstechen. Rosinen mit einem Teelöffel in die Äpfel geben. Die Äpfel in eine Form setzen.",
      "Im vorgeheizten Backofen bei 200 °C etwa 25 Minuten backen, bis sie weich sind.",
    ]);
  });
});
