import {
  avatarShapes, backCoverArt, bookMotifs, recipeNutrition, UNITS, wallShapes, type RecipeNutrition, type Unit, chapterBandArt, COOKBOOK_PAGE, cookbookCoverArt, formatIngredient, mixHex, namesLabel, recipeHeaderArt,
  RECIPE_TITLE_INK, type CastMember, type CookbookCover, type CookbookPalette, type CookbookPaletteName,
} from "@homefarer/shared";
import PDFDocument from "pdfkit";

import type { CookbookFamily, CookbookRecipe } from "./cookbook";
import { drawShapes } from "./draw";
import { fitText, registerBookFonts, type BookFont } from "./fonts";

/**
 * The cookbook as one book: a cover drawn like the app's rooms with the
 * household in it, a contents page, a page opening each chapter, every recipe
 * starting on its own page, and a back cover where everyone waves goodbye.
 * Page numbers run along the foot, the contents link to each recipe, and the
 * PDF's bookmarks follow the chapters.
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

const W = COOKBOOK_PAGE.width;
const H = COOKBOOK_PAGE.height;
const MARGIN = 56;
const FOOT = 40;
const INK = "#1D1B18";
const MUTED = "#6B655C";
const RULE = "#E4DED3";

/**
 * What's in one serving, estimated from the ingredients with the same food
 * table the app uses. Null when too little of the recipe could be read to
 * say anything.
 */
function nutritionOf(r: CookbookRecipe): RecipeNutrition | null {
  const n = recipeNutrition(
    // Units are checked when a recipe is saved; anything else is read as a plain count.
    r.ingredients.map((i) => ({ quantity: i.quantity, unit: i.unit && i.unit in UNITS ? (i.unit as Unit) : null, name: i.name })),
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

type Doc = PDFKit.PDFDocument;

export function cookbookPdf(book: BookOptions): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margin: MARGIN,
      bufferPages: true,
      autoFirstPage: false,
      info: { Title: book.title, Creator: "Homefarer", ...(book.subtitle ? { Subject: book.subtitle } : {}) },
      displayTitle: true,
    });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(new Uint8Array(Buffer.concat(chunks))));
    doc.on("error", reject);
    try {
      bind(doc, book);
      doc.end();
    } catch (e) {
      reject(e);
    }
  });
}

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

function bind(doc: Doc, book: BookOptions) {
  registerBookFonts(doc);
  const p = cover(doc, book);
  const all = book.chapters.flatMap((c) => c.recipes);
  const footers = new Map<number, string>();
  if (book.family.cast.length) {
    byPage(doc, book, p);
    footers.set(doc.bufferedPageRange().count - 1, "By");
  }

  // The contents come next. How many pages they take is known from the number of lines, so they're
  // left blank now and filled in at the end, once every recipe has its page number.
  const contents = contentsLayout(book);
  const contentsStart = doc.bufferedPageRange().count;
  for (let i = 0; i < contents.pages; i++) doc.addPage({ size: "A4", margin: MARGIN });

  const chapterPages: Placed[] = [];
  const recipePages: Placed[][] = book.chapters.map(() => []);
  const outline = doc.outline;

  book.chapters.forEach((chapter, ci) => {
    let item: PDFKit.PDFOutline = outline;
    if (book.chaptered) {
      doc.addPage({ size: "A4", margin: MARGIN });
      const dest = `chapter-${ci + 1}`;
      doc.addNamedDestination(dest);
      chapterPages.push({ chapter: ci, page: doc.bufferedPageRange().count - 1, dest });
      item = outline.addItem(chapter.title);
      chapterOpener(doc, book, chapter, ci, p);
      footers.set(doc.bufferedPageRange().count - 1, chapter.title);
    }
    chapter.recipes.forEach((r, ri) => {
      doc.addPage({ size: "A4", margin: MARGIN });
      const dest = `recipe-${ci + 1}-${ri + 1}`;
      doc.addNamedDestination(dest);
      const first = doc.bufferedPageRange().count - 1;
      recipePages[ci]!.push({ chapter: ci, page: first, dest });
      item.addItem(r.title);
      recipePage(doc, r, book.family, p);
      for (let i = first; i < doc.bufferedPageRange().count; i++) footers.set(i, book.chaptered ? chapter.title : r.title);
    });
  });

  backCover(doc, book, all);

  fillContents(doc, book, contents, contentsStart, chapterPages, recipePages, p);
  chapterPages.forEach((c) => {
    doc.switchToPage(c.page);
    openerList(doc, book.chapters[c.chapter]!, recipePages[c.chapter]!, p);
  });

  // Page numbers along the foot of every page but the covers.
  for (const [index, label] of footers) {
    doc.switchToPage(index);
    // Writing in the bottom margin would start a new page; lift it for the foot.
    const bottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    const y = H - FOOT + 6;
    doc.moveTo(MARGIN, y - 10).lineTo(W - MARGIN, y - 10).lineWidth(0.5).strokeColor(RULE).stroke();
    const fit = set(doc, "bodyMedium", 7.5, MUTED);
    doc.text(fit(label.toUpperCase()), MARGIN, y, { width: W - MARGIN * 2 - 60, characterSpacing: 0.8, lineBreak: false, ellipsis: true });
    set(doc, "display", 10, p.accent);
    doc.text(String(index + 1), W - MARGIN - 60, y - 2, { width: 60, align: "right", lineBreak: false });
    doc.page.margins.bottom = bottom;
  }
}

// ---------------------------------------------------------------------------
// Cover

function cover(doc: Doc, book: BookOptions): CookbookPalette {
  doc.addPage({ size: "A4", margin: 0 });
  const cast = book.coverCast?.length ? book.coverCast : book.family.cast;
  const art = cookbookCoverArt({
    cover: book.cover,
    palette: book.palette,
    cast,
    ingredients: book.chapters.flatMap((c) => c.recipes.map((r) => r.ingredients.map((i) => i.name))),
    seed: book.seed,
  });
  const p = art.palette;
  doc.save();
  doc.rect(0, 0, W, H).clip();
  drawShapes(doc, art.nodes);
  doc.restore();

  const box = art.title;
  const centred = { width: box.width, align: "center" as const };
  let y = box.y;
  // Above the title: the household, unless the title already names it; then the month it was bound.
  const name = book.family.householdName;
  const kicker = name && !book.title.toLowerCase().includes(name.toLowerCase())
    ? name
    : (book.date ?? new Date()).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
  {
    const fit = set(doc, "bodyBold", 9, p.softInk);
    doc.text(fit(kicker.toUpperCase()), box.x, y, { ...centred, characterSpacing: 3, lineBreak: false, ellipsis: true });
    y += 24;
  }
  // The title as large as it can be in three lines at most.
  doc.font("display");
  const title = fitText(doc, book.title);
  let size = book.cover === "wreath" ? 40 : 50;
  while (size > 22 && doc.fontSize(size).heightOfString(title, { width: box.width, lineGap: -size * 0.12 }) > size * 3.1) size -= 2;
  doc.fillColor(p.ink).text(title, box.x, y, { ...centred, lineGap: -size * 0.12 });
  y = doc.y + 8;
  if (book.subtitle) {
    const fit = set(doc, "displayItalic", 15, p.softInk);
    doc.text(fit(book.subtitle), box.x, y, centred);
    y = doc.y + 4;
  }
  // A small rule under the title, like the start of a page.
  const mid = box.x + box.width / 2;
  doc.moveTo(mid - 18, y + 10).lineTo(mid + 18, y + 10).lineWidth(1.4).strokeColor(p.accent).stroke();

  if (art.plaque && art.names.length) {
    const fit = set(doc, "bodyBold", 8.5, "#4A3410");
    const label = fit(namesLabel(art.names));
    doc.text(label, art.plaque.x + 8, art.plaque.y + art.plaque.height / 2 - 4.5, {
      width: art.plaque.width - 16, align: "center", lineBreak: false, ellipsis: true, characterSpacing: 0.4,
    });
  }

  const recipes = book.chapters.reduce((n, c) => n + c.recipes.length, 0);
  const facts = [`${recipes} ${recipes === 1 ? "recipe" : "recipes"}`, book.chaptered ? `${book.chapters.length} ${book.chapters.length === 1 ? "chapter" : "chapters"}` : null]
    .filter(Boolean)
    .join("  ·  ");
  const footInk = book.cover === "wreath" ? p.softInk : mixHex(p.floor, "#FFFFFF", p.dark ? 0.55 : 0.72);
  const fit = set(doc, "bodyMedium", 8, footInk);
  doc.text(fit(facts.toUpperCase()), art.foot.x, art.foot.y, { width: art.foot.width, align: "center", characterSpacing: 1.6, lineBreak: false });
  if (art.names.length) doc.info.Keywords = `${namesLabel(art.names)} on the cover`;
  return p;
}

// ---------------------------------------------------------------------------
// By

const ROLE_LABEL: Record<string, string> = { owner: "Grown-up", admin: "Grown-up", adult: "Grown-up", member: "Grown-up", child: "Child" };

/**
 * Who made the book: everyone in the household as they were on the day it was
 * made, each with their avatar in a round frame and their name below, the
 * grown-ups first, then the children, then the pets.
 */
function byPage(doc: Doc, book: BookOptions, p: CookbookPalette) {
  doc.addPage({ size: "A4", margin: MARGIN });
  doc.outline.addItem("By");
  const paper = p.dark ? "#FBF8F3" : mixHex(p.wallBottom, "#FFFFFF", 0.78);
  doc.rect(0, 0, W, H).fill(paper);

  set(doc, "display", 64, p.ink === "#F4F6FF" || p.dark ? INK : p.ink);
  doc.text("By", MARGIN, 92, { width: W - MARGIN * 2, align: "center", lineBreak: false });
  const date = (book.date ?? new Date()).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const fit = set(doc, "displayItalic", 13, MUTED);
  const who = book.family.householdName ? `The ${book.family.householdName.replace(/^the\s+/i, "")} household` : "The household";
  doc.text(fit(`${who}, as of ${date}`), MARGIN, 172, { width: W - MARGIN * 2, align: "center" });
  const mid = W / 2;
  doc.moveTo(mid - 18, 206).lineTo(mid + 18, 206).lineWidth(1.4).strokeColor(p.accent).stroke();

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
  const top = 250;
  const areaH = H - FOOT - 40 - top;
  const cellW = (W - MARGIN * 2) / cols;
  const cellH = Math.min(areaH / rows, cellW + 50);
  const d = Math.min(cellW - 28, cellH - 62, 170);
  const gridH = cellH * rows;
  const y0 = top + Math.max(0, (areaH - gridH) / 2);

  people.forEach((m, i) => {
    const row = Math.floor(i / cols);
    const inRow = Math.min(cols, n - row * cols);
    // A short last row is centred.
    const x0 = MARGIN + ((cols - inRow) * cellW) / 2;
    const cx = x0 + (i % cols) * cellW + cellW / 2;
    const cy = y0 + row * cellH + d / 2;
    portrait(doc, m, cx, cy, d, p);
    const label = set(doc, "display", Math.max(11, Math.min(17, d / 9)), INK);
    doc.text(label(m.name), cx - cellW / 2 + 6, cy + d / 2 + 10, { width: cellW - 12, align: "center", lineBreak: false, ellipsis: true });
    const pet = m.avatar.kind === "dog" || m.avatar.kind === "cat";
    const role = pet ? (m.avatar.kind === "dog" ? "Dog" : "Cat") : (ROLE_LABEL[roles[m.id] ?? ""] ?? (m.avatar.kind === "kid" ? "Child" : "Grown-up"));
    set(doc, "bodyBold", 7, p.dark ? p.accent : p.softInk);
    doc.text(role.toUpperCase(), cx - cellW / 2 + 6, doc.y + 3, { width: cellW - 12, align: "center", characterSpacing: 1.6, lineBreak: false });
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
  // A little glow behind the head.
  doc.save();
  doc.fillOpacity(0.35);
  doc.circle(cx, cy - r * 0.15, r * 0.7).fill(p.dark ? p.glow : "#FFFFFF");
  doc.restore();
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
// Contents

const CONTENTS_TOP_FIRST = 166;
const CONTENTS_TOP = MARGIN + 8;
const CONTENTS_BOTTOM = H - FOOT - 14;
const ROW = 17;
const CHAPTER_ROW = 34;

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
    if (book.chaptered) y += 8;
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
  // A narrow band of the cover's wall across the top of the first contents page.
  const bandHeight = 132;
  const band = wallShapes(p, {
    width: W, height: bandHeight, floorY: bandHeight - 8, motifs: bookMotifs(book.chapters.flatMap((c) => c.recipes.map((r) => r.ingredients.map((i) => i.name)))),
    seed: `${book.seed}:contents`, glow: { x: W * 0.7, y: bandHeight, r: 220 }, motifScale: 0.9,
    clear: [{ x: MARGIN - 10, y: 40, width: 220, height: 60 }],
  });
  doc.save();
  doc.rect(0, 0, W, bandHeight).clip();
  drawShapes(doc, band);
  doc.restore();
  set(doc, "display", 36, p.ink);
  doc.text("Contents", MARGIN, 56, { lineBreak: false });
  // What the calories beside each recipe are, once, where they first appear.
  if (book.chapters.some((c) => c.recipes.some((r) => nutritionOf(r)))) {
    set(doc, "displayItalic", 9.5, MUTED);
    approxLine(doc, "≈ Calories are estimates for one serving, worked out from the ingredients with typical values.", MARGIN, 140);
  }

  for (const row of layout.rows) {
    doc.switchToPage(start + row.page);
    const bottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    const x = MARGIN;
    const right = W - MARGIN;
    if (row.kind === "chapter") {
      const placed = chapterPages[row.chapter]!;
      set(doc, "display", 11, p.accent);
      doc.text(String(row.chapter + 1).padStart(2, "0"), x, row.y + 12, { lineBreak: false });
      const fit = set(doc, "display", 16, INK);
      doc.text(fit(book.chapters[row.chapter]!.title), x + 30, row.y + 8, { width: right - x - 80, lineBreak: false, ellipsis: true });
      set(doc, "display", 11, p.accent);
      doc.text(String(placed.page + 1), right - 50, row.y + 12, { width: 50, align: "right", lineBreak: false });
      doc.moveTo(x + 30, row.y + 29).lineTo(right, row.y + 29).lineWidth(0.6).strokeColor(RULE).stroke();
      doc.goTo(x, row.y + 4, right - x, CHAPTER_ROW - 8, placed.dest);
    } else {
      const placed = recipePages[row.chapter]![row.recipe!]!;
      const indent = book.chaptered ? 30 : 0;
      const fit = set(doc, "body", 10, INK);
      const title = fit(book.chapters[row.chapter]!.recipes[row.recipe!]!.title);
      const maxTitle = right - x - indent - 130;
      doc.text(title, x + indent, row.y, { width: maxTitle, lineBreak: false, ellipsis: true });
      const used = Math.min(doc.widthOfString(title), maxTitle);
      // Calories a serving, as an overview of the book: an estimate, so marked with ≈.
      const n = nutritionOf(book.chapters[row.chapter]!.recipes[row.recipe!]!);
      if (n) {
        set(doc, "body", 8.5, MUTED);
        approxLine(doc, kcal(n), right - 100, row.y + 1, { width: 64, align: "right" });
      }
      // Dotted leaders to the calories and the page number.
      const from = x + indent + used + 8;
      const to = right - (n ? 106 : 30);
      if (to > from) {
        doc.save();
        doc.moveTo(from, row.y + 8.5).lineTo(to, row.y + 8.5).lineWidth(0.8).dash(0.8, { space: 3.2 }).strokeColor("#C9C1B3").stroke();
        doc.undash();
        doc.restore();
      }
      set(doc, "bodyMedium", 10, MUTED);
      doc.text(String(placed.page + 1), right - 26, row.y, { width: 26, align: "right", lineBreak: false });
      doc.goTo(x + indent, row.y - 2, right - x - indent, ROW, placed.dest);
    }
    doc.page.margins.bottom = bottom;
  }
}

// ---------------------------------------------------------------------------
// Chapter openers

const BAND = 470;

function chapterOpener(doc: Doc, book: BookOptions, chapter: BookChapter, index: number, p: CookbookPalette) {
  const art = chapterBandArt({
    palette: p,
    width: W,
    height: BAND,
    cast: book.family.cast,
    ingredients: chapter.recipes.map((r) => r.ingredients.map((i) => i.name)),
    seed: book.seed,
    index,
  });
  doc.save();
  doc.rect(0, 0, W, BAND).clip();
  drawShapes(doc, art.nodes);
  doc.restore();
  const box = art.textBox;
  set(doc, "bodyBold", 9, p.softInk);
  doc.text(`CHAPTER ${String(index + 1).padStart(2, "0")}`, box.x, box.y, { characterSpacing: 3, lineBreak: false });
  doc.font("display");
  const title = fitText(doc, chapter.title);
  let size = 46;
  while (size > 22 && doc.fontSize(size).heightOfString(title, { width: box.width, lineGap: -size * 0.12 }) > size * 3.3) size -= 2;
  doc.fillColor(p.ink).text(title, box.x, box.y + 24, { width: box.width, lineGap: -size * 0.12 });
  const count = chapter.recipes.length;
  set(doc, "displayItalic", 14, p.softInk);
  doc.text(`${count} ${count === 1 ? "recipe" : "recipes"}`, box.x, doc.y + 10, { width: box.width });
}

/** What's in the chapter, under its band, with page numbers: filled in once the recipes are set. */
function openerList(doc: Doc, chapter: BookChapter, pages: Placed[], p: CookbookPalette) {
  const bottom = doc.page.margins.bottom;
  doc.page.margins.bottom = 0;
  const top = BAND + 40;
  set(doc, "bodyBold", 8, p.accent);
  doc.text("IN THIS CHAPTER", MARGIN, top, { characterSpacing: 2, lineBreak: false });
  const count = chapter.recipes.length;
  const columns = count > 10 ? 2 : 1;
  const gap = 30;
  const colWidth = (W - MARGIN * 2 - gap * (columns - 1)) / columns;
  const perColumn = Math.ceil(count / columns);
  const listTop = top + 26;
  const rowHeight = Math.max(12, Math.min(24, (H - FOOT - 36 - listTop) / Math.max(perColumn, 1)));
  const fontSize = rowHeight < 16 ? 8.5 : 11;
  chapter.recipes.forEach((r, i) => {
    const col = Math.floor(i / perColumn);
    const x = MARGIN + col * (colWidth + gap);
    const y = listTop + (i % perColumn) * rowHeight;
    if (y + rowHeight > H - FOOT - 20) return;
    const fit = set(doc, "body", fontSize, INK);
    const titleText = fit(r.title);
    const maxTitle = colWidth - 40;
    doc.text(titleText, x, y, { width: maxTitle, lineBreak: false, ellipsis: true });
    const used = Math.min(doc.widthOfString(titleText), maxTitle);
    if (x + colWidth - 26 > x + used + 8) {
      doc.save();
      doc.moveTo(x + used + 8, y + fontSize * 0.85).lineTo(x + colWidth - 26, y + fontSize * 0.85).lineWidth(0.8).dash(0.8, { space: 3.2 }).strokeColor("#C9C1B3").stroke();
      doc.undash();
      doc.restore();
    }
    set(doc, "display", fontSize, p.accent);
    doc.text(String(pages[i]!.page + 1), x + colWidth - 24, y, { width: 24, align: "right", lineBreak: false });
    doc.goTo(x, y - 2, colWidth, rowHeight, pages[i]!.dest);
  });
  doc.page.margins.bottom = bottom;
}

// ---------------------------------------------------------------------------
// Recipe pages

const HEADER = 236;

function recipePage(doc: Doc, r: CookbookRecipe, family: CookbookFamily, p: CookbookPalette) {
  const withScene = family.cast.length > 0;
  const art = recipeHeaderArt({
    width: W,
    height: HEADER,
    ingredients: r.ingredients.map((i) => i.name),
    cast: family.cast,
    scene: withScene ? { x: 300, y: 56, width: W - 300 - 24, height: 164 } : null,
    cookId: r.ownerId ?? null,
    seed: r.id ?? r.title,
  });
  doc.save();
  doc.rect(0, 0, W, HEADER).clip();
  drawShapes(doc, art.nodes);
  doc.restore();

  const x = 44;
  const width = withScene ? 250 : W - 88;
  const kicker = r.tags.slice(0, 2).join("  ·  ");
  let y = 46;
  if (kicker) {
    const fit = set(doc, "bodyBold", 8, art.tint.ink);
    doc.text(fit(kicker.toUpperCase()), x, y, { width, characterSpacing: 1.6, lineBreak: false, ellipsis: true });
    y += 18;
  }
  doc.font("display");
  const title = fitText(doc, r.title);
  let size = 30;
  while (size > 16 && doc.fontSize(size).heightOfString(title, { width, lineGap: -size * 0.1 }) > 118) size -= 2;
  doc.fillColor(RECIPE_TITLE_INK).text(title, x, y, { width, height: 124, ellipsis: true, lineGap: -size * 0.1 });
  const facts = [
    `Serves ${r.servings}`,
    r.prepMinutes ? `Prep ${r.prepMinutes} min` : null,
    r.cookMinutes ? `Cook ${r.cookMinutes} min` : null,
  ].filter(Boolean);
  set(doc, "bodyMedium", 9.5, "#4A505B");
  const factsY = doc.y + 10;
  doc.text(facts.join("   ·   "), x, factsY, { width, lineBreak: false });
  // Calories on a line of their own, so the facts never run into the scene.
  const nutrition = nutritionOf(r);
  if (nutrition) {
    set(doc, "bodyMedium", 9.5, art.tint.ink);
    approxLine(doc, `${kcal(nutrition)} a serving (estimate)`, x, factsY + 15);
  }
  if (art.names.length) doc.info.Keywords = doc.info.Keywords ?? `${namesLabel(art.names)} in the kitchen`;

  let top = HEADER + 26;
  if (r.description) {
    const fit = set(doc, "displayItalic", 12, "#3E3A34");
    doc.text(fit(r.description), MARGIN, top, { width: W - MARGIN * 2, lineGap: 2 });
    top = doc.y + 18;
  }
  body(doc, r, top, p, art.tint.background, art.tint.ink);
}

/** A section heading: small caps in the recipe's own color, with a short rule. */
function heading(doc: Doc, text: string, x: number, y: number, color: string): number {
  set(doc, "bodyBold", 8.5, color);
  doc.text(text.toUpperCase(), x, y, { characterSpacing: 2, lineBreak: false });
  doc.moveTo(x, y + 15).lineTo(x + 22, y + 15).lineWidth(1.4).strokeColor(color).stroke();
  return y + 26;
}

const SIDE = 178;
const GUTTER = 26;

interface Measured {
  ingredients: number;
  prep: number;
  steps: number;
}

/**
 * Ingredients in a tinted panel on the left, the mise en place and method on
 * the right, the way a printed cookbook sets a recipe. When the method is too
 * long to sit beside them on the first page, it runs full width below them
 * instead, over as many pages as it takes.
 */
function body(doc: Doc, r: CookbookRecipe, top: number, p: CookbookPalette, panel: string, ink: string) {
  const left = MARGIN;
  const mainX = left + SIDE + GUTTER;
  const mainW = W - MARGIN - mainX;
  const full = W - MARGIN * 2;
  const bottom = H - FOOT - 26;
  const m = measure(doc, r, mainW);
  const nutrition = nutritionOf(r);
  // The estimate sits at the foot of the ingredients panel when there's room; otherwise it goes after the method.
  const inPanel = nutrition && top + m.ingredients + 36 + NUTRITION_HEIGHT <= bottom;
  const sideHeight = m.ingredients + 36 + (inPanel ? NUTRITION_HEIGHT : 0);

  // The ingredients panel.
  const panelHeight = Math.min(sideHeight, bottom - top);
  doc.roundedRect(left, top, SIDE, panelHeight, 10).fill(panel);
  let y = heading(doc, "Ingredients", left + 16, top + 16, ink);
  y = ingredientList(doc, r, left + 16, y, SIDE - 32, ink);
  if (inPanel) nutritionBlock(doc, nutrition, left + 16, top + panelHeight - NUTRITION_HEIGHT + 4, SIDE - 32, ink);
  const after = (y2: number) => (nutrition && !inPanel ? nutritionLine(doc, nutrition, y2, ink) : y2);

  const rightTop = top;
  const rightHeight = (r.prepSteps.length ? m.prep + 30 : 0) + (r.steps.length ? m.steps + 30 : 0);
  if (rightTop + rightHeight <= bottom) {
    let ry = rightTop + 2;
    if (r.prepSteps.length) ry = prepList(doc, r, mainX, heading(doc, "Mise en place", mainX, ry, ink), mainW, ink) + 16;
    if (r.steps.length) ry = stepList(doc, r, mainX, heading(doc, "Method", mainX, ry, ink), mainW, ink, p);
    source(doc, r, after(Math.max(ry, top + panelHeight) + 20));
    return;
  }
  // The mise en place beside the panel when it fits there, and the method below, full width.
  let ry = rightTop + 2;
  if (r.prepSteps.length && rightTop + m.prep + 30 <= bottom) {
    ry = prepList(doc, r, mainX, heading(doc, "Mise en place", mainX, ry, ink), mainW, ink) + 6;
  }
  let below = Math.max(ry, top + panelHeight) + 22;
  if (r.prepSteps.length && ry === rightTop + 2) {
    below = flowCheck(doc, below, 60);
    below = prepList(doc, r, left, heading(doc, "Mise en place", left, below, ink), full, ink) + 16;
  }
  if (r.steps.length) {
    below = flowCheck(doc, below, 70);
    below = stepList(doc, r, left, heading(doc, "Method", left, below, ink), full, ink, p);
  }
  source(doc, r, after(below + 20));
}

const NUTRITION_HEIGHT = 168;
const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/**
 * One serving's estimate, at the foot of the ingredients panel: marked "≈
 * Estimate" the way the app marks it, calories large, the main nutrients
 * below, and how much of the recipe it could read.
 */
function nutritionBlock(doc: Doc, n: RecipeNutrition, x: number, y: number, width: number, ink: string) {
  doc.moveTo(x, y).lineTo(x + width, y).lineWidth(0.6).strokeColor(mixHex(ink, "#FFFFFF", 0.6)).stroke();
  set(doc, "bodyBold", 7.5, ink);
  doc.text("PER SERVING", x, y + 10, { characterSpacing: 1.6, lineBreak: false });
  // The estimate pill.
  const pillW = 52;
  doc.roundedRect(x + width - pillW, y + 7, pillW, 14, 7).lineWidth(0.8).strokeColor(ink).stroke();
  set(doc, "bodyMedium", 7, ink);
  approxLine(doc, "≈ Estimate", x + width - pillW, y + 10.5, { width: pillW, align: "center" });
  const p = n.perServing;
  set(doc, "display", 22, INK);
  const end = approxLine(doc, `≈${Math.round(p.kcal)}`, x, y + 28);
  set(doc, "body", 9, MUTED);
  doc.text("kcal", end + 4, y + 39, { lineBreak: false });
  const rows: [string, string, boolean][] = [
    ["Protein", `${fmt(p.protein)} g`, false],
    ["Carbohydrate", `${fmt(p.carbs)} g`, false],
    ["of which sugars", `${fmt(p.sugar)} g`, true],
    ["Fat", `${fmt(p.fat)} g`, false],
    ["of which saturates", `${fmt(p.satFat)} g`, true],
    ["Fibre", `${fmt(p.fibre)} g`, false],
    ["Salt", `${fmt(p.salt)} g`, false],
  ];
  let ry = y + 60;
  for (const [label, value, sub] of rows) {
    set(doc, sub ? "body" : "bodyMedium", 8, sub ? MUTED : INK);
    doc.text(label, x + (sub ? 8 : 0), ry, { width: width - 50, lineBreak: false });
    set(doc, "body", 8, sub ? MUTED : INK);
    doc.text(value, x + width - 50, ry, { width: 50, align: "right", lineBreak: false });
    ry += 11.5;
  }
  const { read, of } = n.coverage;
  set(doc, "displayItalic", 7.5, MUTED);
  doc.text(read < of ? `From ${read} of ${of} ingredients, so likely more` : "From typical values for every ingredient", x, ry + 3, {
    width, lineBreak: false, ellipsis: true,
  });
}

/** The same estimate on one line, after the method, when the panel had no room for it. */
function nutritionLine(doc: Doc, n: RecipeNutrition, y: number, ink: string): number {
  y = flowCheck(doc, y, 30);
  const p = n.perServing;
  set(doc, "bodyBold", 7.5, ink);
  approxLine(doc, "PER SERVING  ·  ≈ ESTIMATE", MARGIN, y, { characterSpacing: 1.2 });
  const { read, of } = n.coverage;
  set(doc, "body", 9, INK);
  approxLine(doc, `≈ ${Math.round(p.kcal)} kcal  ·  ${fmt(p.protein)} g protein  ·  ${fmt(p.carbs)} g carbs  ·  ${fmt(p.fat)} g fat  ·  ${fmt(p.fibre)} g fibre  ·  ${fmt(p.salt)} g salt`, MARGIN, y + 13);
  if (read < of) {
    set(doc, "displayItalic", 8, MUTED);
    doc.text(`From ${read} of ${of} ingredients, so likely more.`, MARGIN, y + 27, { lineBreak: false });
  }
  return y + 44;
}

/** Starts a new page when there isn't `need` room left from `y`. */
function flowCheck(doc: Doc, y: number, need: number): number {
  if (y + need <= H - FOOT - 26) return y;
  doc.addPage({ size: "A4", margin: MARGIN });
  return MARGIN;
}

function measure(doc: Doc, r: CookbookRecipe, mainW: number): Measured {
  doc.font("body").fontSize(9.5);
  let ingredients = 26;
  let group: string | null = null;
  for (const i of r.ingredients) {
    if (i.group && i.group !== group) {
      group = i.group;
      ingredients += 20;
    }
    ingredients += doc.heightOfString(fitText(doc, ingredientLine(i)), { width: SIDE - 32 - 10 }) + 5;
  }
  doc.font("body").fontSize(10);
  const prep = r.prepSteps.reduce((h, s) => h + doc.heightOfString(fitText(doc, s), { width: mainW - 20, lineGap: 1.5 }) + 7, 26);
  const steps = r.steps.reduce((h, s) => h + doc.heightOfString(fitText(doc, s), { width: mainW - 30, lineGap: 2 }) + 10, 26);
  return { ingredients, prep, steps };
}

function ingredientLine(i: CookbookRecipe["ingredients"][number]): string {
  return formatIngredient(i) + (i.note ? `, ${i.note}` : "");
}

function ingredientList(doc: Doc, r: CookbookRecipe, x: number, y: number, width: number, ink: string): number {
  let group: string | null = null;
  const bottom = H - FOOT - 30;
  for (const i of r.ingredients) {
    if (i.group && i.group !== group) {
      group = i.group;
      const fit = set(doc, "displayItalic", 10.5, ink);
      if (y + 18 > bottom) break;
      doc.text(fit(i.group), x, y + 4, { width, lineBreak: false, ellipsis: true });
      y += 20;
    }
    const fit = set(doc, "body", 9.5, INK);
    const text = fit(ingredientLine(i));
    const h = doc.heightOfString(text, { width: width - 10 });
    if (y + h > bottom) {
      set(doc, "displayItalic", 9.5, ink);
      doc.text("and more on the next page", x, y, { width, lineBreak: false });
      break;
    }
    doc.circle(x + 2, y + 5.5, 1.8).fill(ink);
    doc.fillColor(INK).text(text, x + 10, y, { width: width - 10 });
    y += h + 5;
  }
  return y;
}

function prepList(doc: Doc, r: CookbookRecipe, x: number, y: number, width: number, ink: string): number {
  for (const s of r.prepSteps) {
    const fit = set(doc, "body", 10, INK);
    const text = fit(s);
    y = flowCheck(doc, y, doc.heightOfString(text, { width: width - 20, lineGap: 1.5 }) + 4);
    doc.roundedRect(x, y + 1.5, 9, 9, 2).lineWidth(1).strokeColor(ink).stroke();
    doc.fillColor(INK).text(text, x + 20, y, { width: width - 20, lineGap: 1.5 });
    y = doc.y + 7;
  }
  return y;
}

function stepList(doc: Doc, r: CookbookRecipe, x: number, y: number, width: number, ink: string, p: CookbookPalette): number {
  r.steps.forEach((s, n) => {
    const fit = set(doc, "body", 10, INK);
    const text = fit(s);
    y = flowCheck(doc, y, Math.min(doc.heightOfString(text, { width: width - 30, lineGap: 2 }) + 4, 80));
    set(doc, "display", 15, ink === p.accent ? p.accent : ink);
    doc.text(String(n + 1), x, y - 3, { width: 22, lineBreak: false });
    set(doc, "body", 10, INK);
    doc.text(text, x + 30, y, { width: width - 30, lineGap: 2 });
    y = doc.y + 10;
  });
  return y;
}

function source(doc: Doc, r: CookbookRecipe, y: number) {
  if (!r.sourceUrl) return;
  y = flowCheck(doc, y, 20);
  const fit = set(doc, "body", 8, MUTED);
  doc.text(fit(`Source: ${r.sourceUrl}`), MARGIN, y, { width: W - MARGIN * 2, link: r.sourceUrl, lineBreak: false, ellipsis: true });
}

// ---------------------------------------------------------------------------
// Back cover

function backCover(doc: Doc, book: BookOptions, recipes: CookbookRecipe[]) {
  doc.addPage({ size: "A4", margin: 0 });
  const art = backCoverArt({
    palette: book.palette,
    cast: book.family.cast,
    ingredients: recipes.map((r) => r.ingredients.map((i) => i.name)),
    seed: book.seed,
  });
  const p = art.palette;
  doc.save();
  doc.rect(0, 0, W, H).clip();
  drawShapes(doc, art.nodes);
  doc.restore();
  const t = art.text;
  const centred = { width: t.width, align: "center" as const };
  const from = book.family.householdName ? `From the ${book.family.householdName} kitchen` : "From our kitchen";
  let fit = set(doc, "display", 30, p.ink);
  doc.text(fit(from), t.x, t.y, { ...centred, lineGap: -3 });
  if (art.names.length) {
    fit = set(doc, "displayItalic", 14, p.softInk);
    doc.text(fit(`with love from ${namesLabel(art.names)}`), t.x, doc.y + 10, centred);
  }
  const date = (book.date ?? new Date()).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
  const mid = W / 2;
  const y = doc.y + 22;
  doc.moveTo(mid - 18, y).lineTo(mid + 18, y).lineWidth(1.4).strokeColor(p.accent).stroke();
  const footInk = mixHex(p.floor, "#FFFFFF", p.dark ? 0.55 : 0.72);
  set(doc, "bodyMedium", 8, footInk);
  doc.text(`BOUND WITH HOMEFARER  ·  ${date.toUpperCase()}`, 40, H - 30, { width: W - 80, align: "center", characterSpacing: 1.6, lineBreak: false });
}
