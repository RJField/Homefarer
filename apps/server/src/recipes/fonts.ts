import { createRequire } from "node:module";

/**
 * The cookbook's type: Fraunces, a soft old-style serif, for titles, and Inter
 * for everything you read while cooking. Both are open-source (SIL Open Font
 * License) and come from npm, so a self-hosted server needs nothing else.
 * Only the Latin files are bundled; `fitText` writes anything they lack in a
 * form they have.
 */

const require = createRequire(import.meta.url);
const file = (pkg: string, name: string) => require.resolve(`@fontsource/${pkg}/files/${name}.woff`);

export const BOOK_FONTS = {
  display: file("fraunces", "fraunces-latin-600-normal"),
  displayItalic: file("fraunces", "fraunces-latin-400-italic"),
  displayLight: file("fraunces", "fraunces-latin-300-normal"),
  body: file("inter", "inter-latin-400-normal"),
  bodyMedium: file("inter", "inter-latin-500-normal"),
  bodyBold: file("inter", "inter-latin-700-normal"),
} as const;

export type BookFont = keyof typeof BOOK_FONTS;

export function registerBookFonts(doc: PDFKit.PDFDocument): void {
  for (const [name, path] of Object.entries(BOOK_FONTS)) doc.registerFont(name, path);
}

// Fractions the Latin files lack, written out: "⅓ cup" prints as "1/3 cup".
const SPELLED: Record<string, string> = { "⅓": "1/3", "⅔": "2/3", "⅛": "1/8", "⅜": "3/8", "⅝": "5/8", "⅞": "7/8", "⅕": "1/5", "⅙": "1/6" };

/**
 * Text the current font can print: fractions written out, accented letters it
 * lacks without their accents ("Łódź" -> "Lodz"), and anything else it can't
 * draw left out rather than printed as an empty box.
 */
export function fitText(doc: PDFKit.PDFDocument, s: string): string {
  const font = (doc as unknown as { _font?: { font?: { hasGlyphForCodePoint?: (c: number) => boolean } } })._font?.font;
  const has = font?.hasGlyphForCodePoint?.bind(font);
  const spelled = s.replace(/(\d)?([⅓⅔⅛⅜⅝⅞⅕⅙])/g, (_m, whole: string | undefined, f: string) => `${whole ? `${whole} ` : ""}${SPELLED[f]}`);
  if (!has) return spelled;
  let out = "";
  for (const ch of spelled) {
    const code = ch.codePointAt(0)!;
    if (code < 0x20 || has(code)) {
      out += ch;
      continue;
    }
    const plain = ch.normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
    const extra: Record<string, string> = { Ł: "L", ł: "l", Đ: "D", đ: "d", Ø: "O", ø: "o", ß: "ss", Æ: "AE", æ: "ae", Œ: "OE", œ: "oe" };
    const fallback = [...plain].every((c) => has(c.codePointAt(0)!)) ? plain : (extra[ch] ?? "");
    out += fallback;
  }
  return out;
}
