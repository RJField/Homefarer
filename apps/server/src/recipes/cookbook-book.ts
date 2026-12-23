import {
  avatarShapes, backCoverArt, bookMotifs, recipeNutrition, UNITS, wallShapes, type RecipeNutrition, type Unit, chapterBandArt, COOKBOOK_PAGE, cookbookCoverArt, formatIngredient, mixHex, namesLabel, recipeHeaderArt,
  RECIPE_TITLE_INK, type AvatarNode, type CastMember, type CookbookCover, type CookbookPalette, type CookbookPaletteName,
} from "@homefarer/shared";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import PDFDocument from "pdfkit";

import type { CookbookFamily, CookbookRecipe } from "./cookbook";
import { drawShapes } from "./draw";
import { fitText, registerBookFonts, type BookFont } from "./fonts";

/**
 * The cookbook as one A5 book: a cover drawn like the app's rooms with the
 * household in it, a "By" page, contents, a page opening each chapter, every
 * recipe as a two-page spread (ingredients on the left, method on the right),
 * and a back cover where everyone waves goodbye.
 *
 * It comes in two forms from the same layout:
 * - `cookbookPdf`, to read on a screen or print at home: covers included,
 *   contents that link to each recipe, bookmarks.
 * - `cookbookPrint`, for a print-on-demand printer: the inside pages with 3 mm
 *   of bleed and trim and bleed boxes, and a separate cover with back, spine
 *   and front on one sheet, both tagged sRGB, with no links.
 *
 * Pages are laid out as a printed book is: page 1 is a right-hand page, the
 * margins are wider on the binding side, page numbers sit on the outer edge,
 * chapters open on a right-hand page and recipes start on a left-hand one.
 * Where that leaves a page over, it's a lined Notes page.
 */

export interface BookChapter {
  title: string;
  recipes: CookbookRecipe[];
}

export interface BookOptions {
  title: string;
  subtitle?: string | null;
  cover: CookbookCover;
  palette: CookbookPaletteName;
  chapters: BookChapter[];
  /** Whether the chapters are real ones; a book "A to Z" has a single unnamed run of recipes. */
  chaptered: boolean;
  family: CookbookFamily;
  /** Who is drawn on the cover; everyone when left out. */
  coverCast?: CastMember[];
  /** Keeps the cover's stencil and scene the same from one export to the next. */
  seed: string;
  /** Printed on the back cover. */
  date?: Date;
}

// ---------------------------------------------------------------------------
// The page

const MM = 72 / 25.4;
/** A5 trim size, in points. */
export const BOOK_PAGE = { width: 148 * MM, height: 210 * MM } as const;
const W = BOOK_PAGE.width;
const H = BOOK_PAGE.height;
/** Bleed around every trimmed edge in the print files: 3 mm, which every print-on-demand printer accepts. */
export const BLEED = 3 * MM;
/**
 * The art is designed on an A4 canvas (the app draws the same covers), and
 * scaled down to fit. A4 and A5 have the same proportions, so nothing moves.
 */
const K = W / COOKBOOK_PAGE.width;
/** The binding side's margin, with room for the gutter, and the outer one. Both clear printers' 0.5 in safe zone. */
const INNER = 52;
const OUTER = 40;
const CW = W - INNER - OUTER;
const TOP = 40;
/** Where the text stops, above the page number. */
const BOTTOM = H - 62;
const FOOT_Y = H - 44;
const INK = "#1D1B18";
const MUTED = "#6B655C";
const RULE = "#E4DED3";

type Doc = PDFKit.PDFDocument;

/** What the book being set is for. The layout is set in one synchronous pass, so this is safe to keep here. */
interface Mode {
  print: boolean;
  /** The bleed drawn past each trimmed edge: none on screen. */
  bleed: number;
  /** The index of page 1 in the PDF: 1 when the front cover comes first, 0 in the print interior. */
  first: number;
}
let mode: Mode = { print: false, bleed: 0, first: 1 };

/** The index in the PDF of the page being drawn on. */
function pageIndex(doc: Doc): number {
  const d = doc as unknown as { _pageBuffer: unknown[]; _pageBufferStart: number; page: unknown };
  return d._pageBuffer.indexOf(d.page) + d._pageBufferStart;
}
const folio = (index: number) => index - mode.first + 1;
const isRecto = (index: number) => folio(index) % 2 === 1;
/** The left edge of the text on page `index`: the binding is on the left of a right-hand page. */
const leftOf = (index: number) => (isRecto(index) ? INNER : OUTER);
const left = (doc: Doc) => leftOf(pageIndex(doc));
/** The folio the next page will have. */
const nextFolio = (doc: Doc) => folio(doc.bufferedPageRange().count);

/** Adds a page; in the print file it's larger by the bleed, with the trim marked and the drawing moved inside it. */
function newPage(doc: Doc): void {
  const b = mode.bleed;
  // A small bottom margin, so text never starts a page on its own; the layout places every line itself.
  doc.addPage({ size: [W + 2 * b, H + 2 * b], margins: { top: TOP, left: OUTER, right: OUTER, bottom: 16 + 2 * b } });
  if (mode.print) markTrim(doc, b, W, H);
  if (b) doc.translate(b, b);
}

/** Where the printer trims the page (`width` by `height`, `bleed` in from each edge), and how far the art runs past it. */
function markTrim(doc: Doc, bleed: number, width: number, height: number) {
  const page = doc.page.dictionary.data as Record<string, unknown>;
  page.TrimBox = [bleed, bleed, bleed + width, bleed + height];
  page.BleedBox = [0, 0, width + 2 * bleed, height + 2 * bleed];
}

/** A rectangle reaching into the bleed on every side it touches the trim. */
function bleedRect(doc: Doc, x: number, y: number, w: number, h: number) {
  const b = mode.bleed;
  const x0 = x <= 0 ? -b : x;
  const y0 = y <= 0 ? -b : y;
  const x1 = x + w >= W ? W + b : x + w;
  const y1 = y + h >= H ? H + b : y + h;
  return doc.rect(x0, y0, x1 - x0, y1 - y0);
}

/** Draws art made on the A4 design canvas at (x, y) on the page, clipped to a box. */
function drawArt(doc: Doc, nodes: AvatarNode[], x: number, y: number, clip: () => void) {
  doc.save();
  clip();
  doc.clip();
  doc.translate(x, y).scale(K, K, { origin: [0, 0] });
  drawShapes(doc, nodes);
  doc.restore();
}

/** Runs `draw` on the A4 design canvas, scaled onto the page from (x, y). */
function design(doc: Doc, x: number, y: number, draw: () => void) {
  // PDFKit measures the page's foot in unscaled points, and would start a new page for text low on the canvas.
  const bottom = doc.page.margins.bottom;
  doc.page.margins.bottom = -10_000;
  doc.save();
  doc.translate(x, y).scale(K, K, { origin: [0, 0] });
  draw();
  doc.restore();
  doc.page.margins.bottom = bottom;
}

// ---------------------------------------------------------------------------
// Calories

/**
 * What's in one serving, estimated from the ingredients with the same food
 * table the app uses. Null when too little of the recipe could be read to
 * say anything.
 */
function nutritionOf(r: CookbookRecipe): RecipeNutrition | null {
  const n = recipeNutrition(
    // Units are checked when a recipe is saved; anything else is read as a plain count.
    r.ingredients.map((i) => ({ quantity: i.quantity, unit: i.unit && i.unit in UNITS ? (i.unit as Unit) : null, name: i.name, note: i.note })),
    r.servings,
  );
  return n.coverage.of && n.coverage.read ? n : null;
}

const kcal = (n: RecipeNutrition) => `≈ ${Math.round(n.perServing.kcal)} kcal`;

/**
 * Sets one line of text that may hold "≈", which the book's fonts don't have:
 * each one is drawn as two small waves in the text's color, the width of a
 * figure. The current font, size and color are used; left, right or centred
 * in `width` from `x`.
 */
function approxLine(doc: Doc, text: string, x: number, y: number, opts: { width?: number; align?: "left" | "right" | "center"; characterSpacing?: number } = {}): number {
  const size = (doc as unknown as { _fontSize: number })._fontSize;
  const color = (doc as unknown as { _fillColor?: [unknown] })._fillColor;
  const glyph = size * 0.62;
  const parts = text.split("≈");
  const spacing = opts.characterSpacing ?? 0;
  const widthOf = (t: string) => (t ? doc.widthOfString(fitText(doc, t), { characterSpacing: spacing }) : 0);
  const total = parts.reduce((sum, t) => sum + widthOf(t), 0) + (parts.length - 1) * glyph;
  let at = x;
  if (opts.width !== undefined && opts.align === "right") at = x + opts.width - total;
  if (opts.width !== undefined && opts.align === "center") at = x + (opts.width - total) / 2;
  parts.forEach((t, i) => {
    if (i > 0) {
      const mid = y + size * 0.56;
      const w = glyph * 0.8;
      const gx = at + glyph * 0.1;
      doc.save();
      doc.lineWidth(Math.max(0.5, size * 0.075)).lineCap("round").strokeColor(color ? (color[0] as string) : INK);
      for (const dy of [-size * 0.11, size * 0.11]) {
        doc.moveTo(gx, mid + dy).bezierCurveTo(gx + w * 0.25, mid + dy - size * 0.1, gx + w * 0.4, mid + dy - size * 0.1, gx + w * 0.5, mid + dy)
          .bezierCurveTo(gx + w * 0.6, mid + dy + size * 0.1, gx + w * 0.75, mid + dy + size * 0.1, gx + w, mid + dy).stroke();
      }
      doc.restore();
      at += glyph;
    }
    if (t) {
      doc.text(fitText(doc, t), at, y, { lineBreak: false, characterSpacing: spacing });
      at += widthOf(t);
    }
  });
  return at;
}

// ---------------------------------------------------------------------------
// The two forms

function newDoc(book: BookOptions, extra: PDFKit.PDFDocumentOptions = {}): Doc {
  return new PDFDocument({
    bufferPages: true,
    autoFirstPage: false,
    info: { Title: book.title, Creator: "Homefarer", ...(book.subtitle ? { Subject: book.subtitle } : {}) },
    displayTitle: true,
    ...extra,
  });
}

function finish(doc: Doc, build: () => void): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(new Uint8Array(Buffer.concat(chunks))));
    doc.on("error", reject);
    try {
      registerBookFonts(doc);
      build();
      doc.end();
    } catch (e) {
      reject(e);
    }
  });
}

/** The book to read on a screen or print at home: front cover, the pages, back cover. */
export function cookbookPdf(book: BookOptions): Promise<Uint8Array> {
  const doc = newDoc(book);
  return finish(doc, () => {
    mode = { print: false, bleed: 0, first: 1 };
    newPage(doc);
    const p = coverFront(doc, book, 0, 0, { l: 0, t: 0, r: 0, b: 0 });
    bind(doc, book, p);
    newPage(doc);
    backCover(doc, book, 0, 0, { l: 0, t: 0, r: 0, b: 0 });
  });
}

export interface PrintFiles {
  /** The inside pages, A5 plus 3 mm bleed on every side. */
  interior: Uint8Array;
  /** Back cover, spine and front cover on one sheet, with 3 mm bleed. */
  cover: Uint8Array;
  pages: number;
  /** The spine's width, in millimetres. */
  spineMm: number;
}

/**
 * The spine of a paperback with this many pages, in points: Lulu's formula
 * for its standard papers (pages / 444 + 0.06 in). Other printers give their
 * own figure, which can be passed in instead.
 */
export function spineWidth(pages: number): number {
  return (pages / 444 + 0.06) * 72;
}

/** The files a print-on-demand printer asks for. */
export async function cookbookPrint(book: BookOptions, opts: { spineMm?: number } = {}): Promise<PrintFiles> {
  const print = { pdfVersion: "1.6" as const };
  let pages = 0;
  const interiorDoc = newDoc(book, print);
  const interior = await finish(interiorDoc, () => {
    mode = { print: true, bleed: BLEED, first: 0 };
    const p = cookbookCoverArt({ cover: book.cover, palette: book.palette, cast: [], ingredients: [], seed: book.seed }).palette;
    bind(interiorDoc, book, p);
    pages = interiorDoc.bufferedPageRange().count;
    outputIntent(interiorDoc);
  });

  const spine = opts.spineMm !== undefined ? opts.spineMm * MM : spineWidth(pages);
  const b = BLEED;
  const coverDoc = newDoc(book, print);
  const cover = await finish(coverDoc, () => {
    mode = { print: true, bleed: b, first: 0 };
    coverDoc.addPage({ size: [2 * W + spine + 2 * b, H + 2 * b], margin: 0 });
    markTrim(coverDoc, b, 2 * W + spine, H);
    backCover(coverDoc, book, b, b, { l: b, t: b, r: 0, b });
    const p = coverFront(coverDoc, book, b + W + spine, b, { l: 0, t: b, r: b, b });
    spineArt(coverDoc, book, p, b + W, spine);
    outputIntent(coverDoc);
  });
  return { interior, cover, pages, spineMm: Math.round((spine / MM) * 10) / 10 };
}

/** What's in the print zip, and what to tell the printer. */
export function printNotes(pages: number, spineMm: number, spineGiven: boolean): string {
  return [
    "Your cookbook, ready for a print-on-demand printer (Lulu, Blurb, IngramSpark, Amazon KDP and others).",
    "",
    "cookbook-interior.pdf  The inside pages: A5 (148 x 210 mm), with 3 mm bleed on every side.",
    "cookbook-cover.pdf     Back cover, spine and front cover on one sheet, with 3 mm bleed.",
    "",
    `Pages: ${pages}`,
    `Spine: ${spineMm} mm${spineGiven ? ", as given." : ", from Lulu's formula for its standard papers. If your printer gives a different width for your paper, make the files again with theirs."}`,
    "",
    "When you set up the book, choose: A5 trim size, full colour, paperback (perfect bound).",
    "Colours are RGB, tagged sRGB. Fonts are embedded. Most printers want 24 to 32 pages at least;",
    "a book with only a few recipes may be too short for them.",
    "",
  ].join("\n");
}

/** Tags the colors as sRGB, the profile printers ask RGB files to carry. */
function outputIntent(doc: Doc) {
  const require = createRequire(import.meta.url);
  const icc = readFileSync(join(dirname(require.resolve("pdfkit")), "data", "sRGB_IEC61966_2_1.icc"));
  const profile = doc.ref({ N: 3 });
  profile.end(icc);
  const intent = doc.ref({
    Type: "OutputIntent",
    S: "GTS_PDFX",
    OutputCondition: new String("sRGB"),
    OutputConditionIdentifier: new String("sRGB IEC61966-2.1"),
    Info: new String("sRGB IEC61966-2.1"),
    RegistryName: new String("http://www.color.org"),
    DestOutputProfile: profile,
  });
  intent.end("");
  (doc as unknown as { _root: { data: Record<string, unknown> } })._root.data.OutputIntents = [intent];
}

// ---------------------------------------------------------------------------
// The book

/** Sets text in one of the book's fonts, with anything the font can't print written another way. */
function set(doc: Doc, font: BookFont, size: number, color: string) {
  doc.font(font).fontSize(size).fillColor(color);
  return (s: string) => fitText(doc, s);
}

/** Where each recipe and chapter landed, for the contents. */
interface Placed {
  chapter: number;
  page: number;
  dest: string;
}

/** A link, on screen only: printers turn down files with links on the page. */
function goTo(doc: Doc, x: number, y: number, w: number, h: number, dest: string) {
  if (!mode.print) doc.goTo(x, y, w, h, dest);
}

function bind(doc: Doc, book: BookOptions, p: CookbookPalette) {
  const footers = new Map<number, string>();
  const here = () => doc.bufferedPageRange().count - 1;
  /** Lined pages until the next page falls on the side wanted. */
  const turnTo = (recto: boolean) => {
    while ((nextFolio(doc) % 2 === 1) !== recto) {
      notesPage(doc);
      footers.set(here(), "Notes");
    }
  };

  if (book.family.cast.length) {
    newPage(doc);
    byPage(doc, book, p);
    doc.outline.addItem("By");
    footers.set(here(), "By");
  }

  // The contents come next. How many pages they take is known from the number of lines, so they're
  // left blank now and filled in at the end, once every recipe has its page number.
  const contents = contentsLayout(book);
  const contentsStart = doc.bufferedPageRange().count;
  for (let i = 0; i < contents.pages; i++) {
    newPage(doc);
    footers.set(here(), "Contents");
  }

  const chapterPages: Placed[] = [];
  const recipePages: Placed[][] = book.chapters.map(() => []);
  const outline = doc.outline;

  book.chapters.forEach((chapter, ci) => {
    let item: PDFKit.PDFOutline = outline;
    if (book.chaptered) {
      turnTo(true);
      newPage(doc);
      const dest = `chapter-${ci + 1}`;
      doc.addNamedDestination(dest);
      chapterPages.push({ chapter: ci, page: here(), dest });
      item = outline.addItem(chapter.title);
      chapterOpener(doc, book, chapter, ci, p);
      footers.set(here(), chapter.title);
    }
    chapter.recipes.forEach((r, ri) => {
      turnTo(false);
      newPage(doc);
      const dest = `recipe-${ci + 1}-${ri + 1}`;
      doc.addNamedDestination(dest);
      const first = here();
      recipePages[ci]!.push({ chapter: ci, page: first, dest });
      item.addItem(r.title);
      recipeSpread(doc, r, book.family, p);
      for (let i = first; i <= here(); i++) footers.set(i, book.chaptered ? chapter.title : r.title);
    });
  });
  // An even number of pages, so the back cover backs the last one.
  turnTo(true);

  fillContents(doc, book, contents, contentsStart, chapterPages, recipePages, p);
  chapterPages.forEach((c) => {
    doc.switchToPage(c.page);
    openerList(doc, book.chapters[c.chapter]!, recipePages[c.chapter]!, p);
  });

  // Page numbers on the outer edge of every page; the chapter, or the recipe, beside them on the inner side.
  for (const [index, label] of footers) {
    doc.switchToPage(index);
    const x = leftOf(index);
    const recto = isRecto(index);
    doc.moveTo(x, FOOT_Y - 8).lineTo(x + CW, FOOT_Y - 8).lineWidth(0.5).strokeColor(RULE).stroke();
    const fit = set(doc, "bodyMedium", 6.5, MUTED);
    doc.text(fit(label.toUpperCase()), recto ? x : x + 40, FOOT_Y + 1, { width: CW - 40, align: recto ? "left" : "right", characterSpacing: 0.8, lineBreak: false, ellipsis: true });
    set(doc, "display", 9, p.accent);
    doc.text(String(folio(index)), recto ? x + CW - 40 : x, FOOT_Y - 1, { width: 40, align: recto ? "right" : "left", lineBreak: false });
  }
}

// ---------------------------------------------------------------------------
// Covers

type Edges = { l: number; t: number; r: number; b: number };

/**
 * The front cover, its top left corner at (x, y). The art is always drawn with
 * bleed on every side, so it's centred the same with or without, and clipped
 * to the trim plus `bleed`: none where the cover meets the spine.
 */
function coverFront(doc: Doc, book: BookOptions, x: number, y: number, bleed: Edges): CookbookPalette {
  const b = mode.bleed;
  const cast = book.coverCast?.length ? book.coverCast : book.family.cast;
  const art = cookbookCoverArt({
    cover: book.cover,
    palette: book.palette,
    cast,
    ingredients: book.chapters.flatMap((c) => c.recipes.map((r) => r.ingredients.map((i) => i.name))),
    seed: book.seed,
    width: (W + 2 * b) / K,
    height: (H + 2 * b) / K,
  });
  const p = art.palette;
  doc.save();
  doc.rect(x - bleed.l, y - bleed.t, W + bleed.l + bleed.r, H + bleed.t + bleed.b).clip();
  design(doc, x - b, y - b, () => {
    drawShapes(doc, art.nodes);

    const box = art.title;
    const centred = { width: box.width, align: "center" as const };
    let ty = box.y;
    // Above the title: the household, unless the title already names it; then the month it was bound.
    const name = book.family.householdName;
    const kicker = name && !book.title.toLowerCase().includes(name.toLowerCase())
      ? name
      : (book.date ?? new Date()).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
    {
      const fit = set(doc, "bodyBold", 11, p.softInk);
      doc.text(fit(kicker.toUpperCase()), box.x, ty, { ...centred, characterSpacing: 3, lineBreak: false, ellipsis: true });
      ty += 26;
    }
    // The title as large as it can be in three lines at most.
    doc.font("display");
    const title = fitText(doc, book.title);
    let size = book.cover === "wreath" ? 40 : 50;
    while (size > 22 && doc.fontSize(size).heightOfString(title, { width: box.width, lineGap: -size * 0.12 }) > size * 3.1) size -= 2;
    doc.fillColor(p.ink).text(title, box.x, ty, { ...centred, lineGap: -size * 0.12 });
    ty = doc.y + 8;
    if (book.subtitle) {
      const fit = set(doc, "displayItalic", 17, p.softInk);
      doc.text(fit(book.subtitle), box.x, ty, centred);
      ty = doc.y + 4;
    }
    // A small rule under the title, like the start of a page.
    const mid = box.x + box.width / 2;
    doc.moveTo(mid - 18, ty + 10).lineTo(mid + 18, ty + 10).lineWidth(1.6).strokeColor(p.accent).stroke();

    if (art.plaque && art.names.length) {
      const fit = set(doc, "bodyBold", 10, "#4A3410");
      const label = fit(namesLabel(art.names));
      doc.text(label, art.plaque.x + 8, art.plaque.y + art.plaque.height / 2 - 5.5, {
        width: art.plaque.width - 16, align: "center", lineBreak: false, ellipsis: true, characterSpacing: 0.4,
      });
    }

    const recipes = book.chapters.reduce((n, c) => n + c.recipes.length, 0);
    const facts = [`${recipes} ${recipes === 1 ? "recipe" : "recipes"}`, book.chaptered ? `${book.chapters.length} ${book.chapters.length === 1 ? "chapter" : "chapters"}` : null]
      .filter(Boolean)
      .join("  ·  ");
    const footInk = book.cover === "wreath" ? p.softInk : mixHex(p.floor, "#FFFFFF", p.dark ? 0.55 : 0.72);
    const fit = set(doc, "bodyMedium", 10, footInk);
    // Kept clear of the trim, where printers ask for a safe margin.
    const footY = Math.min(art.foot.y, (H + b) / K - 44);
    doc.text(fit(facts.toUpperCase()), art.foot.x, footY, { width: art.foot.width, align: "center", characterSpacing: 1.6, lineBreak: false });
  });
  doc.restore();
  if (art.names.length) doc.info.Keywords = `${namesLabel(art.names)} on the cover`;
  return p;
}

function backCover(doc: Doc, book: BookOptions, x: number, y: number, bleed: Edges) {
  const b = mode.bleed;
  const width = (W + 2 * b) / K;
  const height = (H + 2 * b) / K;
  const art = backCoverArt({
    palette: book.palette,
    cast: book.family.cast,
    ingredients: book.chapters.flatMap((c) => c.recipes.map((r) => r.ingredients.map((i) => i.name))),
    seed: book.seed,
    width,
    height,
  });
  const p = art.palette;
  doc.save();
  doc.rect(x - bleed.l, y - bleed.t, W + bleed.l + bleed.r, H + bleed.t + bleed.b).clip();
  design(doc, x - b, y - b, () => {
    drawShapes(doc, art.nodes);
    const t = art.text;
    const centred = { width: t.width, align: "center" as const };
    const from = book.family.householdName ? `From the ${book.family.householdName} kitchen` : "From our kitchen";
    let fit = set(doc, "display", 30, p.ink);
    doc.text(fit(from), t.x, t.y, { ...centred, lineGap: -3 });
    if (art.names.length) {
      fit = set(doc, "displayItalic", 16, p.softInk);
      doc.text(fit(`with love from ${namesLabel(art.names)}`), t.x, doc.y + 10, centred);
    }
    const date = (book.date ?? new Date()).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
    const mid = width / 2;
    const ry = doc.y + 22;
    doc.moveTo(mid - 18, ry).lineTo(mid + 18, ry).lineWidth(1.6).strokeColor(p.accent).stroke();
    const footInk = mixHex(p.floor, "#FFFFFF", p.dark ? 0.55 : 0.72);
    set(doc, "bodyMedium", 10, footInk);
    doc.text(`BOUND WITH HOMEFARER  ·  ${date.toUpperCase()}`, 60, height - b / K - 50, { width: width - 120, align: "center", characterSpacing: 1.6, lineBreak: false });
  });
  doc.restore();
}

/** The spine: the floor's color, with the title down it when it's wide enough to read (about 80 pages up). */
function spineArt(doc: Doc, book: BookOptions, p: CookbookPalette, x: number, width: number) {
  const b = mode.bleed;
  doc.rect(x, 0, width, H + 2 * b).fill(p.floor);
  if (width < 0.25 * 72) return;
  // Printers keep text 1/16 in clear of each fold.
  const size = Math.min(12, width - 2 * 0.0625 * 72);
  doc.save();
  // Read from top to bottom, as English-language spines are.
  doc.translate(x + width / 2, b).rotate(90, { origin: [0, 0] });
  const fit = set(doc, "display", size, mixHex(p.floor, "#FFFFFF", p.dark ? 0.8 : 0.9));
  const text = fit(book.title);
  doc.text(text, 24, -size * 0.62, { width: H - 48, align: "center", lineBreak: false, ellipsis: true });
  doc.restore();
}

// ---------------------------------------------------------------------------
// By

const ROLE_LABEL: Record<string, string> = { owner: "Grown-up", admin: "Grown-up", adult: "Grown-up", member: "Grown-up", child: "Child" };

/**
 * Who made the book: everyone in the household as they were on the day it was
 * made, each with their avatar in a round frame and their name below, the
 * grown-ups first, then the children, then the pets. Drawn on the A4 design
 * canvas and scaled to the page.
 */
function byPage(doc: Doc, book: BookOptions, p: CookbookPalette) {
  const paper = p.dark ? "#FBF8F3" : mixHex(p.wallBottom, "#FFFFFF", 0.78);
  bleedRect(doc, 0, 0, W, H).fill(paper);
  const DW = W / K;
  const DH = H / K;
  // Wide enough for the binding on either side.
  const M = INNER / K;

  design(doc, 0, 0, () => {
    set(doc, "display", 64, p.ink === "#F4F6FF" || p.dark ? INK : p.ink);
    doc.text("By", M, 80, { width: DW - M * 2, align: "center", lineBreak: false });
    const date = (book.date ?? new Date()).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
    const fit = set(doc, "displayItalic", 15, MUTED);
    const who = book.family.householdName ? `The ${book.family.householdName.replace(/^the\s+/i, "")} household` : "The household";
    doc.text(fit(`${who}, as of ${date}`), M, 160, { width: DW - M * 2, align: "center" });
    const mid = DW / 2;
    doc.moveTo(mid - 18, 198).lineTo(mid + 18, 198).lineWidth(1.6).strokeColor(p.accent).stroke();

    const order = ["owner", "admin", "adult", "member", "child"];
    const roles = book.family.roles ?? {};
    const rank = (m: CastMember) => {
      if (m.avatar.kind === "dog" || m.avatar.kind === "cat") return 10;
      const role = roles[m.id];
      return role ? order.indexOf(role) : m.avatar.kind === "kid" ? 4 : 2;
    };
    const people = [...book.family.cast].map((m, i) => ({ m, i })).sort((a, b) => rank(a.m) - rank(b.m) || a.i - b.i).map((x) => x.m);

    // A grid that keeps the frames big for a small household and fits up to five across for a big one.
    const n = people.length;
    const cols = n <= 2 ? n : n <= 4 ? 2 : n <= 9 ? 3 : n <= 16 ? 4 : 5;
    const rows = Math.ceil(n / cols);
    const top = 240;
    const areaH = DH - 90 - top;
    const cellW = (DW - M * 2) / cols;
    const cellH = Math.min(areaH / rows, cellW + 56);
    const d = Math.min(cellW - 28, cellH - 68, 170);
    const gridH = cellH * rows;
    const y0 = top + Math.max(0, (areaH - gridH) / 2);

    people.forEach((m, i) => {
      const row = Math.floor(i / cols);
      const inRow = Math.min(cols, n - row * cols);
      // A short last row is centred.
      const x0 = M + ((cols - inRow) * cellW) / 2;
      const cx = x0 + (i % cols) * cellW + cellW / 2;
      const cy = y0 + row * cellH + d / 2;
      portrait(doc, m, cx, cy, d, p);
      const label = set(doc, "display", Math.max(13, Math.min(19, d / 8)), INK);
      doc.text(label(m.name), cx - cellW / 2 + 6, cy + d / 2 + 10, { width: cellW - 12, align: "center", lineBreak: false, ellipsis: true });
      const pet = m.avatar.kind === "dog" || m.avatar.kind === "cat";
      const role = pet ? (m.avatar.kind === "dog" ? "Dog" : "Cat") : (ROLE_LABEL[roles[m.id] ?? ""] ?? (m.avatar.kind === "kid" ? "Child" : "Grown-up"));
      set(doc, "bodyBold", 9, p.dark ? p.accent : p.softInk);
      doc.text(role.toUpperCase(), cx - cellW / 2 + 6, doc.y + 3, { width: cellW - 12, align: "center", characterSpacing: 1.6, lineBreak: false });
    });
  });
}

/** One avatar in a round frame: people from the waist up, pets whole. */
function portrait(doc: Doc, m: CastMember, cx: number, cy: number, d: number, p: CookbookPalette) {
  const r = d / 2;
  const pet = m.avatar.kind === "dog" || m.avatar.kind === "cat";
  const backdrop = p.dark ? mixHex(p.wallBottom, p.glow, 0.35) : mixHex(p.wallTop, "#FFFFFF", 0.25);
  doc.circle(cx + 2, cy + 4, r + 4).fill(mixHex(backdrop, "#000000", 0.12));
  doc.circle(cx, cy, r + 4).fill("#FFFFFF");
  doc.save();
  doc.circle(cx, cy, r).clip();
  doc.rect(cx - r, cy - r, d, d).fill(backdrop);
  // A little glow behind the head, mixed into the backdrop rather than see-through, which printers prefer.
  doc.circle(cx, cy - r * 0.15, r * 0.7).fill(mixHex(backdrop, p.dark ? p.glow : "#FFFFFF", 0.35));
  const k = pet ? (d * 1.25) / 120 : (d * 1.42) / 120;
  // People: the head near the top of the frame. Pets: standing on its bottom edge.
  const tx = cx - 60 * k;
  const kid = m.avatar.kind === "kid";
  // A child's head sits lower in their drawing, so their frame looks a little further down.
  const ty = pet ? cy + r * 0.92 - 116 * k : kid ? cy - r - 24 * k : cy - r - 2 * k;
  doc.translate(tx, ty).scale(k, k, { origin: [0, 0] });
  drawShapes(doc, avatarShapes(m.avatar, { mood: pet ? "joy" : "happy", pose: pet ? "down" : "wave", flip: pet }));
  doc.restore();
}

// ---------------------------------------------------------------------------
// Notes

/** A lined page for notes: where the layout leaves a page over, so chapters and recipes start on the right side. */
function notesPage(doc: Doc) {
  newPage(doc);
  const x = left(doc);
  set(doc, "display", 18, MUTED);
  doc.text("Notes", x, TOP + 8, { lineBreak: false });
  for (let y = TOP + 64; y <= BOTTOM - 6; y += 22) {
    doc.moveTo(x, y).lineTo(x + CW, y).lineWidth(0.5).strokeColor(RULE).stroke();
  }
}

// ---------------------------------------------------------------------------
// Contents

const CONTENTS_BAND = 96;
const CONTENTS_TOP_FIRST = 128;
const CONTENTS_TOP = TOP + 6;
const CONTENTS_BOTTOM = BOTTOM;
const ROW = 15;
const CHAPTER_ROW = 28;

interface ContentsRow {
  kind: "chapter" | "recipe";
  chapter: number;
  recipe?: number;
  page: number;
  y: number;
}

/** Every line of the contents and the page it falls on. Fixed heights, so it's known before the book is set. */
function contentsLayout(book: BookOptions): { pages: number; rows: ContentsRow[] } {
  const rows: ContentsRow[] = [];
  let page = 0;
  let y = CONTENTS_TOP_FIRST;
  const room = (h: number) => {
    if (y + h > CONTENTS_BOTTOM) {
      page += 1;
      y = CONTENTS_TOP;
    }
  };
  book.chapters.forEach((c, ci) => {
    if (book.chaptered) {
      // A chapter heading never sits alone at the foot of a page.
      room(CHAPTER_ROW + ROW * Math.min(2, c.recipes.length));
      rows.push({ kind: "chapter", chapter: ci, page, y });
      y += CHAPTER_ROW;
    }
    c.recipes.forEach((_, ri) => {
      room(ROW);
      rows.push({ kind: "recipe", chapter: ci, recipe: ri, page, y });
      y += ROW;
    });
    if (book.chaptered) y += 6;
  });
  return { pages: page + 1, rows };
}

function fillContents(
  doc: Doc,
  book: BookOptions,
  layout: { pages: number; rows: ContentsRow[] },
  start: number,
  chapterPages: Placed[],
  recipePages: Placed[][],
  p: CookbookPalette,
) {
  doc.switchToPage(start);
  const b = mode.bleed;
  const x0 = leftOf(start);
  // A narrow band of the cover's wall across the top of the first contents page.
  const bandW = (W + 2 * b) / K;
  const bandH = (CONTENTS_BAND + b) / K;
  const band = wallShapes(p, {
    width: bandW, height: bandH, floorY: bandH - 8 / K, motifs: bookMotifs(book.chapters.flatMap((c) => c.recipes.map((r) => r.ingredients.map((i) => i.name)))),
    seed: `${book.seed}:contents`, glow: { x: bandW * 0.7, y: bandH, r: 220 }, motifScale: 0.9,
    clear: [{ x: (x0 + b - 10) / K, y: (b + 30) / K, width: 170 / K, height: 44 / K }],
  });
  drawArt(doc, band, -b, -b, () => bleedRect(doc, 0, 0, W, CONTENTS_BAND));
  set(doc, "display", 26, p.ink);
  doc.text("Contents", x0, 40, { lineBreak: false });
  // What the calories beside each recipe are, once, where they first appear.
  if (book.chapters.some((c) => c.recipes.some((r) => nutritionOf(r)))) {
    set(doc, "displayItalic", 8, MUTED);
    approxLine(doc, "≈ Calories are estimates for one serving, from typical values.", x0, 104);
  }

  for (const row of layout.rows) {
    doc.switchToPage(start + row.page);
    const x = leftOf(start + row.page);
    const right = x + CW;
    if (row.kind === "chapter") {
      const placed = chapterPages[row.chapter]!;
      set(doc, "display", 9.5, p.accent);
      doc.text(String(row.chapter + 1).padStart(2, "0"), x, row.y + 10, { lineBreak: false });
      const fit = set(doc, "display", 13, INK);
      doc.text(fit(book.chapters[row.chapter]!.title), x + 24, row.y + 7, { width: right - x - 70, lineBreak: false, ellipsis: true });
      set(doc, "display", 9.5, p.accent);
      doc.text(String(folio(placed.page)), right - 40, row.y + 10, { width: 40, align: "right", lineBreak: false });
      doc.moveTo(x + 24, row.y + 24).lineTo(right, row.y + 24).lineWidth(0.6).strokeColor(RULE).stroke();
      goTo(doc, x, row.y + 4, right - x, CHAPTER_ROW - 8, placed.dest);
    } else {
      const placed = recipePages[row.chapter]![row.recipe!]!;
      const indent = book.chaptered ? 24 : 0;
      const fit = set(doc, "body", 9, INK);
      const title = fit(book.chapters[row.chapter]!.recipes[row.recipe!]!.title);
      const maxTitle = right - x - indent - 104;
      doc.text(title, x + indent, row.y, { width: maxTitle, lineBreak: false, ellipsis: true });
      const used = Math.min(doc.widthOfString(title), maxTitle);
      // Calories a serving, as an overview of the book: an estimate, so marked with ≈.
      const n = nutritionOf(book.chapters[row.chapter]!.recipes[row.recipe!]!);
      if (n) {
        set(doc, "body", 7.5, MUTED);
        approxLine(doc, kcal(n), right - 84, row.y + 1, { width: 56, align: "right" });
      }
      // Dotted leaders to the calories and the page number.
      const from = x + indent + used + 6;
      const to = right - (n ? 90 : 26);
      if (to > from) {
        doc.save();
        doc.moveTo(from, row.y + 7.5).lineTo(to, row.y + 7.5).lineWidth(0.7).dash(0.7, { space: 2.8 }).strokeColor("#C9C1B3").stroke();
        doc.undash();
        doc.restore();
      }
      set(doc, "bodyMedium", 9, MUTED);
      doc.text(String(folio(placed.page)), right - 22, row.y, { width: 22, align: "right", lineBreak: false });
      goTo(doc, x + indent, row.y - 2, right - x - indent, ROW, placed.dest);
    }
  }
}

// ---------------------------------------------------------------------------
// Chapter openers

const BAND = 322;

/** A chapter opens on a right-hand page: the chapter's band of art, its title, and what's in it. */
function chapterOpener(doc: Doc, book: BookOptions, chapter: BookChapter, index: number, p: CookbookPalette) {
  const b = mode.bleed;
  const art = chapterBandArt({
    palette: p,
    width: (W + 2 * b) / K,
    height: (BAND + b) / K,
    cast: book.family.cast,
    ingredients: chapter.recipes.map((r) => r.ingredients.map((i) => i.name)),
    seed: book.seed,
    index,
  });
  drawArt(doc, art.nodes, -b, -b, () => bleedRect(doc, 0, 0, W, BAND));
  const x = left(doc);
  const width = art.textBox.width * K - (x - (art.textBox.x * K - b));
  const y = art.textBox.y * K - b;
  set(doc, "bodyBold", 7.5, p.softInk);
  doc.text(`CHAPTER ${String(index + 1).padStart(2, "0")}`, x, y, { characterSpacing: 2.5, lineBreak: false });
  doc.font("display");
  const title = fitText(doc, chapter.title);
  let size = 32;
  while (size > 16 && doc.fontSize(size).heightOfString(title, { width, lineGap: -size * 0.12 }) > size * 3.3) size -= 2;
  doc.fillColor(p.ink).text(title, x, y + 17, { width, lineGap: -size * 0.12 });
  const count = chapter.recipes.length;
  set(doc, "displayItalic", 10.5, p.softInk);
  doc.text(`${count} ${count === 1 ? "recipe" : "recipes"}`, x, doc.y + 7, { width });
}

/** What's in the chapter, under its band, with page numbers: filled in once the recipes are set. */
function openerList(doc: Doc, chapter: BookChapter, pages: Placed[], p: CookbookPalette) {
  const x0 = left(doc);
  const top = BAND + 28;
  set(doc, "bodyBold", 7, p.accent);
  doc.text("IN THIS CHAPTER", x0, top, { characterSpacing: 2, lineBreak: false });
  const count = chapter.recipes.length;
  const columns = count > 10 ? 2 : 1;
  const gap = 20;
  const colWidth = (CW - gap * (columns - 1)) / columns;
  const perColumn = Math.ceil(count / columns);
  const listTop = top + 20;
  const rowHeight = Math.max(11, Math.min(18, (BOTTOM - listTop) / Math.max(perColumn, 1)));
  const fontSize = rowHeight < 14 ? 7.5 : 9.5;
  chapter.recipes.forEach((r, i) => {
    const col = Math.floor(i / perColumn);
    const x = x0 + col * (colWidth + gap);
    const y = listTop + (i % perColumn) * rowHeight;
    if (y + rowHeight > BOTTOM + 6) return;
    const fit = set(doc, "body", fontSize, INK);
    const titleText = fit(r.title);
    const maxTitle = colWidth - 34;
    doc.text(titleText, x, y, { width: maxTitle, lineBreak: false, ellipsis: true });
    const used = Math.min(doc.widthOfString(titleText), maxTitle);
    if (x + colWidth - 22 > x + used + 6) {
      doc.save();
      doc.moveTo(x + used + 6, y + fontSize * 0.85).lineTo(x + colWidth - 22, y + fontSize * 0.85).lineWidth(0.7).dash(0.7, { space: 2.8 }).strokeColor("#C9C1B3").stroke();
      doc.undash();
      doc.restore();
    }
    set(doc, "display", fontSize, p.accent);
    doc.text(String(folio(pages[i]!.page)), x + colWidth - 20, y, { width: 20, align: "right", lineBreak: false });
    goTo(doc, x, y - 2, colWidth, rowHeight, pages[i]!.dest);
  });
}

// ---------------------------------------------------------------------------
// Recipes

const HEADER = 172;

/** One line of the ingredients panel: a group's name, or an ingredient. */
interface IngredientRow {
  group: boolean;
  text: string;
}

/**
 * A recipe across two facing pages. On the left: the header with the
 * household in the kitchen, the title, and the ingredients in a tinted panel,
 * with the calories below when there's room. On the right: the mise en place
 * and the method, so everything is in view while cooking. A long method runs
 * on over the page; the recipe always ends on a right-hand page.
 */
function recipeSpread(doc: Doc, r: CookbookRecipe, family: CookbookFamily, p: CookbookPalette) {
  const b = mode.bleed;
  const x = left(doc);
  const withScene = family.cast.length > 0;
  const sceneX = W * 0.47;
  const art = recipeHeaderArt({
    width: (W + 2 * b) / K,
    height: (HEADER + b) / K,
    ingredients: r.ingredients.map((i) => i.name),
    cast: family.cast,
    scene: withScene ? { x: (sceneX + b) / K, y: (34 + b) / K, width: (W - 14 - sceneX) / K, height: (HEADER - 46) / K } : null,
    cookId: r.ownerId ?? null,
    seed: r.id ?? r.title,
  });
  drawArt(doc, art.nodes, -b, -b, () => bleedRect(doc, 0, 0, W, HEADER));
  const ink = art.tint.ink;
  const panel = art.tint.background;

  const width = withScene ? sceneX - x - 10 : CW;
  const kicker = r.tags.slice(0, 2).join("  ·  ");
  let y = 32;
  if (kicker) {
    const fit = set(doc, "bodyBold", 6.5, ink);
    doc.text(fit(kicker.toUpperCase()), x, y, { width, characterSpacing: 1.4, lineBreak: false, ellipsis: true });
    y += 13;
  }
  doc.font("display");
  const title = fitText(doc, r.title);
  let size = 22;
  while (size > 13 && doc.fontSize(size).heightOfString(title, { width, lineGap: -size * 0.1 }) > 74) size -= 1;
  doc.fillColor(RECIPE_TITLE_INK).text(title, x, y, { width, height: 80, ellipsis: true, lineGap: -size * 0.1 });
  const facts = [
    `Serves ${r.servings}`,
    r.prepMinutes ? `Prep ${r.prepMinutes} min` : null,
    r.cookMinutes ? `Cook ${r.cookMinutes} min` : null,
  ].filter(Boolean);
  set(doc, "bodyMedium", 7.5, "#4A505B");
  const factsY = doc.y + 7;
  doc.text(facts.join("  ·  "), x, factsY, { width, lineBreak: false, ellipsis: true });
  // Calories on a line of their own, so the facts never run into the scene.
  const nutrition = nutritionOf(r);
  if (nutrition) {
    set(doc, "bodyMedium", 7.5, ink);
    approxLine(doc, `${kcal(nutrition)} a serving (estimate)`, x, factsY + 12);
  }
  if (art.names.length) doc.info.Keywords = doc.info.Keywords ?? `${namesLabel(art.names)} in the kitchen`;

  let top = HEADER + 18;
  if (r.description) {
    const fit = set(doc, "displayItalic", 10, "#3E3A34");
    doc.text(fit(r.description), x, top, { width: CW, lineGap: 1.5, height: 70, ellipsis: true });
    top = doc.y + 14;
  }

  // The ingredients, in two columns when there are many.
  const rows = ingredientRows(r);
  let rest = rows;
  let below = top;
  if (rows.length) {
    const placed = ingredientPanel(doc, rows, x, top, BOTTOM - top, panel, ink, "Ingredients");
    rest = placed.rest;
    below = placed.bottom + 16;
  }
  const nutritionHere = nutrition && !rest.length && below + NUTRITION_HEIGHT <= BOTTOM;
  if (nutritionHere) nutritionBlock(doc, nutrition, x, below, 180, ink);

  // The right-hand page.
  newPage(doc);
  bleedRect(doc, 0, 0, W, 12).fill(panel);
  const rx = left(doc);
  const fit = set(doc, "display", 11, ink);
  doc.text(fit(r.title), rx, TOP, { width: CW, lineBreak: false, ellipsis: true });
  let ry = TOP + 26;
  while (rest.length) {
    const placed = ingredientPanel(doc, rest, left(doc), ry, BOTTOM - ry, panel, ink, "Ingredients, continued");
    rest = placed.rest;
    ry = placed.bottom + 18;
    if (rest.length) ry = flowCheck(doc, BOTTOM, 1);
  }
  if (r.prepSteps.length) {
    ry = flowCheck(doc, ry, 50);
    ry = prepList(doc, r, heading(doc, "Mise en place", left(doc), ry, ink), ink) + 10;
  }
  if (r.steps.length) {
    ry = flowCheck(doc, ry, 60);
    ry = stepList(doc, r, heading(doc, "Method", left(doc), ry, ink), ink, p);
  }
  if (nutrition && !nutritionHere) ry = nutritionLine(doc, nutrition, ry + 10, ink);
  source(doc, r, ry + 12);
}

/** A section heading: small caps in the recipe's own color, with a short rule. */
function heading(doc: Doc, text: string, x: number, y: number, color: string): number {
  set(doc, "bodyBold", 7.5, color);
  doc.text(text.toUpperCase(), x, y, { characterSpacing: 1.8, lineBreak: false });
  doc.moveTo(x, y + 13).lineTo(x + 20, y + 13).lineWidth(1.2).strokeColor(color).stroke();
  return y + 22;
}

function ingredientLine(i: CookbookRecipe["ingredients"][number]): string {
  return formatIngredient(i) + (i.note ? `, ${i.note}` : "");
}

function ingredientRows(r: CookbookRecipe): IngredientRow[] {
  const rows: IngredientRow[] = [];
  let group: string | null = null;
  for (const i of r.ingredients) {
    if (i.group && i.group !== group) {
      group = i.group;
      rows.push({ group: true, text: i.group });
    }
    rows.push({ group: false, text: ingredientLine(i) });
  }
  return rows;
}

const PAD = 14;
const COL_GAP = 16;
const ING_SIZE = 8.5;

function rowHeight(doc: Doc, row: IngredientRow, width: number): number {
  if (row.group) return 16;
  set(doc, "body", ING_SIZE, INK);
  return doc.heightOfString(fitText(doc, row.text), { width: width - 9 }) + 4;
}

/**
 * The ingredients in a tinted panel from (x, y), as much as fits in `room`:
 * two balanced columns when the list is long, one otherwise. A group's name
 * is never left at the foot of a column. Returns what didn't fit.
 */
function ingredientPanel(doc: Doc, rows: IngredientRow[], x: number, y: number, room: number, panel: string, ink: string, title: string): { rest: IngredientRow[]; bottom: number } {
  const columns = rows.filter((r) => !r.group).length > 7 ? 2 : 1;
  const colW = (CW - 2 * PAD - COL_GAP * (columns - 1)) / columns;
  const heights = rows.map((r) => rowHeight(doc, r, colW));
  const head = PAD + 22;
  const maxCol = room - head - PAD;
  const cols: number[][] = [];
  if (columns === 2) {
    // Balanced: split where the first column passes half the total.
    const total = heights.reduce((a, h) => a + h, 0);
    let split = 0;
    for (let acc = 0; split < rows.length && acc + heights[split]! <= total / 2 + 0.01; split++) acc += heights[split]!;
    if (split < rows.length && split > 0 && rows[split - 1]!.group) split -= 1;
    const sum = (from: number, to: number) => heights.slice(from, to).reduce((a, h) => a + h, 0);
    if (Math.max(sum(0, split), sum(split, rows.length)) <= maxCol) cols.push(range(0, split), range(split, rows.length));
  }
  if (!cols.length) {
    // Fill each column in turn, as far as the page goes.
    let i = 0;
    for (let c = 0; c < columns; c++) {
      const col: number[] = [];
      let used = 0;
      while (i < rows.length && used + heights[i]! <= maxCol) {
        used += heights[i]!;
        col.push(i++);
      }
      if (col.length && rows[col[col.length - 1]!]!.group && i < rows.length) col.pop(), i--;
      cols.push(col);
    }
  }
  const placed = cols.flat();
  const rest = rows.slice(placed.length ? Math.max(...placed) + 1 : 0);
  if (!placed.length) return { rest, bottom: y };
  const inner = Math.max(...cols.map((c) => c.reduce((a, i) => a + heights[i]!, 0)));
  const height = head + inner + PAD - 4;
  doc.roundedRect(x, y, CW, height, 8).fill(panel);
  heading(doc, title, x + PAD, y + PAD, ink);
  cols.forEach((col, c) => {
    const cx = x + PAD + c * (colW + COL_GAP);
    let cy = y + head;
    for (const i of col) {
      const row = rows[i]!;
      if (row.group) {
        const fit = set(doc, "displayItalic", 9.5, ink);
        doc.text(fit(row.text), cx, cy + 3, { width: colW, lineBreak: false, ellipsis: true });
      } else {
        doc.circle(cx + 2, cy + 4.8, 1.6).fill(ink);
        const fit = set(doc, "body", ING_SIZE, INK);
        doc.text(fit(row.text), cx + 9, cy, { width: colW - 9 });
      }
      cy += heights[i]!;
    }
  });
  return { rest, bottom: y + height };
}

const range = (from: number, to: number) => Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i);

const NUTRITION_HEIGHT = 150;
const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/**
 * One serving's estimate, below the ingredients: marked "≈ Estimate" the way
 * the app marks it, calories large, the main nutrients below, and how much of
 * the recipe it could read.
 */
function nutritionBlock(doc: Doc, n: RecipeNutrition, x: number, y: number, width: number, ink: string) {
  doc.moveTo(x, y).lineTo(x + width, y).lineWidth(0.6).strokeColor(mixHex(ink, "#FFFFFF", 0.6)).stroke();
  set(doc, "bodyBold", 6.5, ink);
  doc.text("PER SERVING", x, y + 9, { characterSpacing: 1.4, lineBreak: false });
  // The estimate pill.
  const pillW = 46;
  doc.roundedRect(x + width - pillW, y + 6, pillW, 12, 6).lineWidth(0.7).strokeColor(ink).stroke();
  set(doc, "bodyMedium", 6, ink);
  approxLine(doc, "≈ Estimate", x + width - pillW, y + 9, { width: pillW, align: "center" });
  const p = n.perServing;
  set(doc, "display", 18, INK);
  const end = approxLine(doc, `≈${Math.round(p.kcal)}`, x, y + 24);
  set(doc, "body", 8, MUTED);
  doc.text("kcal", end + 3, y + 33, { lineBreak: false });
  const rows: [string, string, boolean][] = [
    ["Protein", `${fmt(p.protein)} g`, false],
    ["Carbohydrate", `${fmt(p.carbs)} g`, false],
    ["of which sugars", `${fmt(p.sugar)} g`, true],
    ["Fat", `${fmt(p.fat)} g`, false],
    ["of which saturates", `${fmt(p.satFat)} g`, true],
    ["Fibre", `${fmt(p.fibre)} g`, false],
    ["Salt", `${fmt(p.salt)} g`, false],
  ];
  let ry = y + 52;
  for (const [label, value, sub] of rows) {
    set(doc, sub ? "body" : "bodyMedium", 7.5, sub ? MUTED : INK);
    doc.text(label, x + (sub ? 8 : 0), ry, { width: width - 50, lineBreak: false });
    set(doc, "body", 7.5, sub ? MUTED : INK);
    doc.text(value, x + width - 50, ry, { width: 50, align: "right", lineBreak: false });
    ry += 10.5;
  }
  const { read, of } = n.coverage;
  set(doc, "displayItalic", 7, MUTED);
  doc.text(read < of ? `From ${read} of ${of} ingredients, so likely more` : "From typical values for every ingredient", x, ry + 3, {
    width, lineBreak: false, ellipsis: true,
  });
}

/** The same estimate on one line, after the method, when the left-hand page had no room for it. */
function nutritionLine(doc: Doc, n: RecipeNutrition, y: number, ink: string): number {
  y = flowCheck(doc, y, 40);
  const x = left(doc);
  const p = n.perServing;
  set(doc, "bodyBold", 6.5, ink);
  approxLine(doc, "PER SERVING  ·  ≈ ESTIMATE", x, y, { characterSpacing: 1.2 });
  const { read, of } = n.coverage;
  set(doc, "body", 8, INK);
  approxLine(doc, `≈ ${Math.round(p.kcal)} kcal  ·  ${fmt(p.protein)} g protein  ·  ${fmt(p.carbs)} g carbs  ·  ${fmt(p.fat)} g fat`, x, y + 12);
  approxLine(doc, `${fmt(p.fibre)} g fibre  ·  ${fmt(p.salt)} g salt`, x, y + 23);
  if (read < of) {
    set(doc, "displayItalic", 7, MUTED);
    doc.text(`From ${read} of ${of} ingredients, so likely more.`, x, y + 35, { lineBreak: false });
  }
  return y + 48;
}

/** Turns the page when there isn't `need` room left from `y`. */
function flowCheck(doc: Doc, y: number, need: number): number {
  if (y + need <= BOTTOM) return y;
  newPage(doc);
  return TOP + 4;
}

function prepList(doc: Doc, r: CookbookRecipe, y: number, ink: string): number {
  for (const s of r.prepSteps) {
    const fit = set(doc, "body", 9, INK);
    const text = fit(s);
    y = flowCheck(doc, y, doc.heightOfString(text, { width: CW - 18, lineGap: 1.5 }) + 4);
    const x = left(doc);
    doc.roundedRect(x, y + 1.5, 8, 8, 2).lineWidth(0.9).strokeColor(ink).stroke();
    doc.fillColor(INK).text(text, x + 18, y, { width: CW - 18, lineGap: 1.5 });
    y = doc.y + 6;
  }
  return y;
}

function stepList(doc: Doc, r: CookbookRecipe, y: number, ink: string, p: CookbookPalette): number {
  r.steps.forEach((s, n) => {
    const fit = set(doc, "body", 9.5, INK);
    const text = fit(s);
    y = flowCheck(doc, y, Math.min(doc.heightOfString(text, { width: CW - 24, lineGap: 1.8 }) + 4, 70));
    const x = left(doc);
    set(doc, "display", 13, ink === p.accent ? p.accent : ink);
    doc.text(String(n + 1), x, y - 2.5, { width: 20, lineBreak: false });
    set(doc, "body", 9.5, INK);
    doc.text(text, x + 24, y, { width: CW - 24, lineGap: 1.8 });
    y = doc.y + 8;
  });
  return y;
}

function source(doc: Doc, r: CookbookRecipe, y: number) {
  if (!r.sourceUrl) return;
  y = flowCheck(doc, y, 16);
  const fit = set(doc, "body", 7, MUTED);
  doc.text(fit(`Source: ${r.sourceUrl}`), left(doc), y, { width: CW, ...(mode.print ? {} : { link: r.sourceUrl }), lineBreak: false, ellipsis: true });
}
