import { avatarShapes, formatIngredient, namesLabel, recipeHeaderArt, RECIPE_TITLE_INK, type CastMember } from "@homefarer/shared";
import { zipSync } from "fflate";
import PDFDocument from "pdfkit";

import { drawShapes } from "./draw";

/**
 * Cookbook export: one simple, printable PDF per recipe, zipped together.
 * Each PDF opens with a header band: a stencil of the recipe's ingredients,
 * with the family in a little scene in front of it. Then it lists the
 * ingredients, the mise en place and the cooking steps, matching how the app
 * shows a recipe, and ends with the family's avatars in a row.
 */

/** Whose cookbook this is: drawn into the header and footer. */
export interface CookbookFamily {
  householdName: string | null;
  cast: CastMember[];
  /** Each person's role in the household ("owner", "adult", "child"), by id. Pets have none. */
  roles?: Record<string, string>;
}

export interface CookbookRecipe {
  /** Keeps the header's colors and scene the same as in the app. */
  id?: string;
  /** Who added it: they're the one at the stove. */
  ownerId?: string;
  /** The household it belongs to, whose family is drawn in its header. */
  householdId?: string | null;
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

const PAGE_WIDTH = 595.28; // A4
const HEADER_HEIGHT = 230;
const MARGIN = 56;

export function recipePdf(r: CookbookRecipe, family: CookbookFamily = { householdName: null, cast: [] }): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: MARGIN, info: { Title: printable(r.title), Creator: "Homefarer" } });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(new Uint8Array(Buffer.concat(chunks))));
    doc.on("error", reject);

    const muted = "#555555";
    header(doc, r, family);
    if (r.description) doc.fontSize(11).font("Helvetica").fillColor("black").text(printable(r.description));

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
    footer(doc, family);
    doc.end();
  });
}

/** The colored band: ingredient stencil, title on the left, the family on the right. */
function header(doc: PDFKit.PDFDocument, r: CookbookRecipe, family: CookbookFamily) {
  const withScene = family.cast.length > 0;
  const art = recipeHeaderArt({
    width: PAGE_WIDTH,
    height: HEADER_HEIGHT,
    ingredients: r.ingredients.map((i) => i.name),
    cast: family.cast,
    scene: withScene ? { x: 300, y: 52, width: PAGE_WIDTH - 300 - 24, height: 164 } : null,
    cookId: r.ownerId ?? null,
    seed: r.id ?? r.title,
  });
  // The stencil tiles past the band's edges; keep it inside.
  doc.save();
  doc.rect(0, 0, PAGE_WIDTH, HEADER_HEIGHT).clip();
  drawShapes(doc, art.nodes);
  doc.restore();

  const x = 40;
  const width = withScene ? 250 : PAGE_WIDTH - 80;
  const kicker = [family.householdName, r.tags[0]].filter(Boolean).join("  ·  ");
  const kickerY = 42;
  const titleY = kicker ? kickerY + 18 : kickerY;
  // The title goes into the file first, so text readers (our own PDF import
  // included) find it before the small line above it.
  const title = printable(r.title);
  doc.font("Helvetica-Bold").fillColor(RECIPE_TITLE_INK);
  // Long titles step down a size or two so they stay on the band.
  let size = 28;
  while (size > 16 && doc.fontSize(size).heightOfString(title, { width }) > 120) size -= 2;
  doc.text(title, x, titleY, { width, height: 130, ellipsis: true });
  const afterTitle = doc.y;
  if (kicker) {
    doc.font("Helvetica-Bold").fontSize(8.5).fillColor(art.tint.ink);
    doc.text(printable(kicker).toUpperCase(), x, kickerY, { width, characterSpacing: 1, lineBreak: false, ellipsis: true });
  }
  doc.y = afterTitle;
  const facts = [
    `Serves ${r.servings}`,
    r.prepMinutes ? `Prep ${r.prepMinutes} min` : null,
    r.cookMinutes ? `Cook ${r.cookMinutes} min` : null,
  ].filter(Boolean);
  doc.font("Helvetica").fontSize(10).fillColor("#4A505B");
  doc.moveDown(0.8).text(facts.join("  ·  "), x, doc.y, { width });
  if (r.tags.length > 1) doc.text(printable(r.tags.join(", ")), { width, lineBreak: false, ellipsis: true });

  doc.x = MARGIN;
  doc.y = HEADER_HEIGHT + 24;
  if (art.names.length) {
    // The scene is a picture; say who is in it for screen readers and search.
    doc.info.Subject = `${namesLabel(art.names)} with ${r.title}`;
  }
}

/** The household in a row at the end, like a signature. */
function footer(doc: PDFKit.PDFDocument, family: CookbookFamily) {
  if (family.cast.length === 0) return;
  const size = 40;
  const bottom = doc.page.height - doc.page.margins.bottom;
  if (doc.y + size + 24 > bottom) doc.addPage();
  const top = doc.y + 24;
  doc.moveTo(MARGIN, top).lineTo(PAGE_WIDTH - MARGIN, top).lineWidth(0.5).stroke("#E2E4EA");
  let x = MARGIN - 8;
  const ground = top + 8 + size;
  let lastWasPet = false;
  for (const m of family.cast.slice(0, 8)) {
    const pet = m.avatar.kind === "dog" || m.avatar.kind === "cat";
    // A little room where the people end and the pets begin.
    if (pet && !lastWasPet) x += size * 0.14;
    lastWasPet = pet;
    const k = (size / 120) * (pet ? 0.72 : 1);
    doc.save();
    doc.translate(x, ground - 116 * k).scale(k, k, { origin: [0, 0] });
    drawShapes(doc, avatarShapes(m.avatar, { mood: "happy" }));
    doc.restore();
    x += pet ? size * 0.62 : size * 0.5;
  }
  const from = family.householdName ? `From the ${family.householdName} kitchen, with Homefarer` : "Made with Homefarer";
  doc.font("Helvetica").fontSize(9).fillColor("#5A606B");
  doc.text(printable(from), x + 12, ground - 14, { width: PAGE_WIDTH - MARGIN - x - 12, align: "right", lineBreak: false });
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

export async function cookbookZip(
  recipes: CookbookRecipe[],
  familyOf: (r: CookbookRecipe) => CookbookFamily | undefined = () => undefined,
): Promise<Uint8Array> {
  const names = fileNames(recipes.map((r) => r.title));
  const pdfs = await Promise.all(recipes.map((r) => recipePdf(r, familyOf(r))));
  const files: Record<string, Uint8Array> = {};
  names.forEach((name, i) => (files[`cookbook/${name}`] = pdfs[i]!));
  return zipSync(files, { level: 0 }); // PDFs are already compressed.
}
