import { getDocumentProxy } from "unpdf";

export const MAX_PDF_BYTES = 10 * 1024 * 1024;

/** Text of a PDF, one line per line on the page, in reading order. Empty for scans. */
export async function pdfText(bytes: Uint8Array): Promise<string> {
  const pdf = await getDocumentProxy(bytes);
  try {
    if (pdf.numPages > 40) throw new Error("too many pages");
    const pages: string[] = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      const content = await page.getTextContent();
      const items: TextItem[] = [];
      for (const it of content.items) {
        if (!("str" in it) || it.str === "") continue;
        const [, , c, d, x, y] = it.transform as number[];
        const size = Math.hypot(c!, d!) || it.height || 10;
        items.push({ str: it.str, x: x!, y: y!, width: it.width, size });
      }
      pages.push(readingOrder(items).join("\n"));
    }
    return pages.join("\n").trim();
  } finally {
    await pdf.cleanup();
  }
}

export function looksLikePdf(bytes: Uint8Array): boolean {
  return bytes.length > 5 && String.fromCharCode(...bytes.subarray(0, 5)) === "%PDF-";
}

/** A run of text on a page. x and y are the start of its baseline, in points, y going up. */
export interface TextItem {
  str: string;
  x: number;
  y: number;
  width: number;
  size: number;
}

interface Block {
  items: TextItem[];
  x0: number;
  x1: number;
  top: number;
  bottom: number;
}

/**
 * Puts the text of one page into the order a person reads it.
 *
 * PDFs store text in the order it was drawn, which is often not the reading
 * order: design tools draw every heading first, then each text box, and a
 * bullet can come after its line. So this rebuilds the order from where the
 * text sits on the page:
 *  1. Runs drawn one after the other, on the same line or the line below,
 *     form a block (a paragraph, a list, a "PREP TIME / 15 mins" pair).
 *  2. Blocks are ordered top to bottom; where the page splits into columns,
 *     each column is read to its end before the next one.
 */
export function readingOrder(items: readonly TextItem[]): string[] {
  const blocks: Block[] = [];
  let current: Block | null = null;
  for (const it of items) {
    if (!it.str.trim() && current) {
      current.items.push(it); // Spaces stay with their block; they don't decide anything.
      continue;
    }
    if (!current || !continues(current, it)) {
      current = { items: [], x0: Infinity, x1: -Infinity, top: -Infinity, bottom: Infinity };
      blocks.push(current);
    }
    current.items.push(it);
    if (it.str.trim()) grow(current, it);
  }
  // A blank line between blocks keeps paragraphs apart.
  return order(blocks.filter((b) => b.x0 !== Infinity)).flatMap((b, i) => (i === 0 ? blockLines(b) : ["", ...blockLines(b)]));
}

function grow(b: Block, it: TextItem): void {
  b.x0 = Math.min(b.x0, it.x);
  b.x1 = Math.max(b.x1, it.x + it.width);
  b.top = Math.max(b.top, it.y + it.size * 0.8);
  b.bottom = Math.min(b.bottom, it.y - it.size * 0.2);
}

/** Whether a run carries on the block: same line nearby, or the next line down, lined up with it. */
function continues(b: Block, it: TextItem): boolean {
  const last = b.items[b.items.length - 1]!;
  const size = Math.max(last.size, it.size);
  const dy = last.y - it.y;
  // On the same line, a run further along (the value beside a label) joins; one before it only if close (a bullet).
  if (Math.abs(dy) < size * 0.5) return it.x >= b.x0 - size * 3 && it.x <= b.x1 + size * 6;
  const nextLine = dy > 0 && dy <= size * 2.1;
  return nextLine && it.x >= b.x0 - size * 3 && it.x <= b.x1;
}

/** Lines of a block, top to bottom, each read left to right. */
function blockLines(b: Block): string[] {
  const rows: { y: number; size: number; items: TextItem[] }[] = [];
  for (const it of b.items) {
    const row = rows.find((r) => Math.abs(r.y - it.y) < Math.max(r.size, it.size) * 0.5);
    if (row) row.items.push(it);
    else rows.push({ y: it.y, size: it.size, items: [it] });
  }
  rows.sort((a, c) => c.y - a.y);
  return rows
    .map((r) => {
      const sorted = [...r.items].sort((a, c) => a.x - c.x);
      let line = "";
      let end = -Infinity;
      for (const it of sorted) {
        const gap = it.x - end;
        if (line && gap > it.size * 0.15 && !/\s$/.test(line) && !/^\s/.test(it.str)) line += " ";
        line += it.str;
        end = Math.max(end, it.x + it.width);
      }
      return fixLigatures(line.replace(/\s+/g, " ").trim());
    })
    .filter(Boolean);
}

/**
 * Some PDFs draw ligatures with no text behind them, which reads as "\uFFFD".
 * Inside a word that is nearly always "ff" (Löffel, coffee); at the end of
 * one, "ft" (Umluft, soft). A guess, but the person checks the import.
 */
function fixLigatures(line: string): string {
  return line.replace(/\uFFFD(?=\p{L})/gu, "ff").replace(/(?<=\p{L})\uFFFD/gu, "ft");
}

const overlapsX = (a: { x0: number; x1: number }, b: { x0: number; x1: number }) => a.x0 < b.x1 - 1 && b.x0 < a.x1 - 1;
const overlapsY = (a: Block, b: Block) => a.bottom < b.top && b.bottom < a.top;

interface Range {
  x0: number;
  x1: number;
}

/** Groups items into runs where each overlaps the next one, by the given test. */
function chain<T>(things: T[], sortKey: (t: T) => number, together: (a: T[], b: T) => boolean): T[][] {
  const groups: T[][] = [];
  for (const t of [...things].sort((a, b) => sortKey(a) - sortKey(b))) {
    const last = groups[groups.length - 1];
    if (last && together(last, t)) last.push(t);
    else groups.push([t]);
  }
  return groups;
}

function span(blocks: Block[]): Range {
  return { x0: Math.min(...blocks.map((b) => b.x0)), x1: Math.max(...blocks.map((b) => b.x1)) };
}

/** Side-by-side groups of blocks in one row, left to right. Narrow ones (step numbers, icons) join their neighbour. */
function columnsOf(row: Block[]): Block[][] {
  const cols = chain(row, (b) => b.x0, (group, b) => b.x0 < span(group).x1 - 1);
  const size = Math.max(...row.flatMap((b) => b.items.map((i) => i.size)));
  for (let i = cols.length - 1; i >= 0 && cols.length > 1; i--) {
    const r = span(cols[i]!);
    if (r.x1 - r.x0 >= size * 3) continue;
    const into = i + 1 < cols.length ? i + 1 : i - 1;
    cols[into]!.push(...cols[i]!);
    cols.splice(i, 1);
  }
  return cols;
}

function order(blocks: Block[]): Block[] {
  if (blocks.length <= 1) return blocks;
  // Rows: blocks that share some height, top to bottom.
  const rows = chain(blocks, (b) => -b.top, (group, b) => group.some((g) => overlapsY(g, b)));

  // Rows with the same columns in the same places form one section, read column by column.
  // A row with one block that sits inside one of those columns joins the section too.
  const sections: { ranges: Range[]; blocks: Block[] }[] = [];
  for (const row of rows) {
    const ranges = columnsOf(row).map(span);
    let prev = sections[sections.length - 1];
    // Far below the last section (a page footer, say), a row starts afresh.
    const size = Math.max(...row.flatMap((b) => b.items.map((i) => i.size)));
    if (prev && Math.min(...prev.blocks.map((b) => b.bottom)) - Math.max(...row.map((b) => b.top)) > size * 3.5) prev = undefined;
    if (prev && fits(prev.ranges, ranges)) {
      prev.blocks.push(...row);
      ranges.forEach((r) => {
        const c = prev.ranges.find((p) => overlapsX(p, r))!;
        c.x0 = Math.min(c.x0, r.x0);
        c.x1 = Math.max(c.x1, r.x1);
      });
    } else if (prev && prev.ranges.length === 1 && ranges.length > 1 && fits(ranges, prev.ranges)) {
      // A heading just above one of the columns starts that column.
      prev.ranges = ranges.map((r) => (overlapsX(r, prev.ranges[0]!) ? { x0: Math.min(r.x0, prev.ranges[0]!.x0), x1: Math.max(r.x1, prev.ranges[0]!.x1) } : r));
      prev.blocks.push(...row);
    } else {
      sections.push({ ranges, blocks: [...row] });
    }
  }

  return sections.flatMap((s) => {
    if (s.ranges.length === 1) {
      // One column: rows top to bottom, side-by-side blocks left to right.
      return chain(s.blocks, (b) => -b.top, (group, b) => group.some((g) => overlapsY(g, b))).flatMap((row) =>
        row.length === 1 ? row : [...row].sort((a, b) => a.x0 - b.x0),
      );
    }
    const sorted = [...s.ranges].sort((a, b) => a.x0 - b.x0);
    const home = (b: Block) => sorted.find((c) => overlapsX(b, c)) ?? nearest(sorted, b);
    return sorted.flatMap((r) => order(s.blocks.filter((b) => home(b) === r)));
  });
}

function nearest(ranges: Range[], b: Block): Range {
  const dist = (r: Range) => Math.max(r.x0 - b.x1, b.x0 - r.x1, 0);
  return ranges.reduce((best, r) => (dist(r) < dist(best) ? r : best));
}

/** Whether a row's columns line up with a section's: each inside one column, or a single block inside one. */
function fits(section: Range[], row: Range[]): boolean {
  if (section.length < 2) return false;
  // Fewer columns, but more than one, is a different layout. More columns can be a table inside a column.
  if (row.length < section.length && row.length !== 1) return false;
  const used = new Set<Range>();
  for (const r of row) {
    const hits = section.filter((c) => overlapsX(c, r));
    if (hits.length !== 1) return false;
    used.add(hits[0]!);
  }
  return row.length === 1 || used.size === section.length;
}
