import { formatIngredient } from "@homefarer/shared";
import { zipSync } from "fflate";
import PDFDocument from "pdfkit";

/**
 * Cookbook export: one simple, printable PDF per recipe, zipped together.
 * Each PDF lists the ingredients, then the mise en place, then the cooking
 * steps, matching how the app shows a recipe.
 */

export interface CookbookRecipe {
  title: string;
  description: string | null;
  servings: number;
  prepMinutes: number | null;
  cookMinutes: number | null;
  tags: string[];
  sourceUrl: string | null;
  ingredients: { quantity: number | null; unit: string | null; name: string; note: string | null; group: string | null }[];
  prepSteps: string[];
  steps: string[];
}

// The built-in PDF fonts cover Western European text. Fractions outside that
// set are written out, so "⅓ cup" prints as "1/3 cup".
const SPELLED: Record<string, string> = { "⅓": "1/3", "⅔": "2/3", "⅛": "1/8", "⅜": "3/8", "⅝": "5/8", "⅞": "7/8" };
function printable(s: string): string {
  return s
    .replace(/(\d)?([⅓⅔⅛⅜⅝⅞])/g, (_m, whole: string | undefined, f: string) => `${whole ? `${whole} ` : ""}${SPELLED[f]}`)
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/…/g, "...");
}

export function recipePdf(r: CookbookRecipe): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 56, info: { Title: printable(r.title), Creator: "Homefarer" } });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(new Uint8Array(Buffer.concat(chunks))));
    doc.on("error", reject);

    const muted = "#555555";
    doc.font("Helvetica-Bold").fontSize(22).text(printable(r.title));
    const facts = [
      `Serves ${r.servings}`,
      r.prepMinutes ? `Prep ${r.prepMinutes} min` : null,
      r.cookMinutes ? `Cook ${r.cookMinutes} min` : null,
    ].filter(Boolean);
    doc.moveDown(0.3).font("Helvetica").fontSize(10).fillColor(muted).text(facts.join("  ·  "));
    if (r.tags.length) doc.text(printable(r.tags.join(", ")));
    if (r.description) doc.moveDown(0.6).fontSize(11).fillColor("black").text(printable(r.description));

    const heading = (t: string) => doc.moveDown(1).font("Helvetica-Bold").fontSize(13).fillColor("black").text(t).moveDown(0.3);

    heading("Ingredients");
    let group: string | null = null;
    for (const i of r.ingredients) {
      if (i.group && i.group !== group) {
        group = i.group;
        doc.moveDown(0.2).font("Helvetica-Oblique").fontSize(10).fillColor(muted).text(printable(i.group));
      }
      const line = formatIngredient(i) + (i.note ? `, ${i.note}` : "");
      doc.font("Helvetica").fontSize(11).fillColor("black").text(`•  ${printable(line)}`, { indent: 6 });
    }

    if (r.prepSteps.length) {
      heading("Mise en place");
      doc.font("Helvetica").fontSize(10).fillColor(muted).text("Do all of this before you start cooking.").moveDown(0.3);
      r.prepSteps.forEach((s) => doc.fontSize(11).fillColor("black").text(`[ ]  ${printable(s)}`));
    }

    if (r.steps.length) {
      heading("Method");
      r.steps.forEach((s, n) => doc.font("Helvetica").fontSize(11).fillColor("black").text(`${n + 1}.  ${printable(s)}`).moveDown(0.3));
    }

    if (r.sourceUrl) {
      doc.moveDown(1).fontSize(9).fillColor(muted).text(`Source: ${r.sourceUrl}`, { link: r.sourceUrl });
    }
    doc.end();
  });
}

/** "Tomato pasta!" -> "tomato-pasta"; repeats get a number. */
function fileNames(titles: string[]): string[] {
  const used = new Map<string, number>();
  return titles.map((t) => {
    const base = t.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "recipe";
    const n = (used.get(base) ?? 0) + 1;
    used.set(base, n);
    return `${n === 1 ? base : `${base}-${n}`}.pdf`;
  });
}

export async function cookbookZip(recipes: CookbookRecipe[]): Promise<Uint8Array> {
  const names = fileNames(recipes.map((r) => r.title));
  const pdfs = await Promise.all(recipes.map(recipePdf));
  const files: Record<string, Uint8Array> = {};
  names.forEach((name, i) => (files[`cookbook/${name}`] = pdfs[i]!));
  return zipSync(files, { level: 0 }); // PDFs are already compressed.
}
