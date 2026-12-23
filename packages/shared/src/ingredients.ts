import { parseUnit, type Unit } from "./units";

/**
 * Reads one recipe ingredient line into parts, without AI:
 * "1 1/2 cups flour, sifted" -> 1.5 cup, "flour", note "sifted".
 * Lines it can't read keep their text as the name, so nothing is lost.
 */

export interface ParsedIngredient {
  quantity: number | null;
  unit: Unit | null;
  name: string;
  note: string | null;
}

const VULGAR: Record<string, number> = {
  "¼": 0.25, "½": 0.5, "¾": 0.75, "⅓": 1 / 3, "⅔": 2 / 3, "⅛": 0.125, "⅜": 0.375, "⅝": 0.625, "⅞": 0.875,
  "⅕": 0.2, "⅖": 0.4, "⅗": 0.6, "⅘": 0.8, "⅙": 1 / 6, "⅚": 5 / 6,
};

const WORD_NUMBERS: Record<string, number> = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  twelve: 12, half: 0.5, dozen: 12,
};

/** Words that only count things, like "2 cloves garlic"; kept in the name so meaning stays. */
export const COUNT_WORDS: ReadonlySet<string> = new Set([
  "clove", "cloves", "can", "cans", "tin", "tins", "slice", "slices", "pinch", "pinches", "bunch", "bunches",
  "sprig", "sprigs", "stalk", "stalks", "head", "heads", "handful", "handfuls", "packet", "packets", "jar", "jars",
  "sheet", "sheets", "stick", "sticks", "dash", "dashes", "leaf", "leaves", "strip", "strips",
  // German: Prise, Zehe, Dose, Bund, Becher, Packung, Päckchen, Scheibe, Messerspitze.
  "prise", "prisen", "zehe", "zehen", "dose", "dosen", "bund", "becher", "packung", "packungen", "päckchen", "pck",
  "scheibe", "scheiben", "msp",
]);

/** Number at the start: "1", "1.5", "1,5", "1/2", "1 1/2", "1½", "½", "1-2" (takes the higher). */
const NUMBER = /^(\d+(?:[.,]\d+)?)?\s*(?:(\d+)\/(\d+)|([¼½¾⅓⅔⅛⅜⅝⅞⅕⅖⅗⅘⅙⅚]))?(?:\s*(?:-|–|to)\s*(\d+(?:[.,]\d+)?))?/;

function readNumber(text: string): { value: number; rest: string } | null {
  // A bare fraction first, so "1/2" is not read as "1" followed by "/2".
  const bare = /^(\d+)\/(\d+)/.exec(text);
  if (bare) return { value: Number(bare[1]) / Number(bare[2]), rest: text.slice(bare[0].length) };
  const m = NUMBER.exec(text);
  if (!m || m[0].trim() === "") return null;
  let value = m[1] ? Number(m[1].replace(",", ".")) : 0;
  if (m[2] && m[3]) {
    const frac = Number(m[2]) / Number(m[3]);
    // "1/2" alone vs "1 1/2": if there is no whole part the fraction is the value.
    value = m[1] ? value + frac : frac;
  }
  if (m[4]) value += VULGAR[m[4]]!;
  if (m[5]) value = Number(m[5].replace(",", "."));
  return { value, rest: text.slice(m[0].length) };
}

/** Words that only describe what follows: "boneless, skinless chicken" is chicken, not a thing called "boneless". */
const LEADING_WORDS = new Set([
  "large", "medium", "small", "big", "extra-large", "fresh", "ripe", "firm", "raw", "dried", "frozen", "lean", "good-quality",
  "boneless", "skinless", "bone-in", "skin-on", "free-range", "organic", "unsalted", "salted", "sweet", "hot", "thick", "thin",
  "große", "kleine", "mittelgroße", "frische", "frischer", "frisches", "reife", "getrocknete",
]);

/** Where the name ends and the note starts: the first comma that isn't between describing words. -1 when there's none. */
function noteComma(text: string): number {
  for (let at = text.indexOf(","); at >= 0; at = text.indexOf(",", at + 1)) {
    const words = text.slice(0, at).toLowerCase().split(/[\s,]+/).filter(Boolean);
    if (!words.every((w) => LEADING_WORDS.has(w))) return at;
  }
  return -1;
}

export function parseIngredientLine(raw: string): ParsedIngredient {
  let text = raw.replace(/\s+/g, " ").replace(/^[-•*▢□]\s*/, "").trim();
  let quantity: number | null = null;
  let unit: Unit | null = null;

  const num = readNumber(text);
  if (num) {
    quantity = num.value;
    text = num.rest.trim();
  } else {
    const word = /^(an?|one|two|three|four|five|six|seven|eight|nine|ten|twelve|half|dozen)\b\s*/i.exec(text);
    if (word) {
      quantity = WORD_NUMBERS[word[1]!.toLowerCase()]!;
      text = text.slice(word[0].length);
    }
  }

  if (quantity !== null) {
    // Unit right after the number: "200g", "2 cups", "1 fl oz", "3 Tbsp."
    const unitMatch = /^(fl\.? ?oz|[a-zA-Z]+\.?)(?=\s|$|,|\()/.exec(text);
    if (unitMatch) {
      const u = parseUnit(unitMatch[1]!.replace("fl. oz", "fl oz"));
      if (u) {
        unit = u;
        text = text.slice(unitMatch[0].length).trim();
      }
    }
    // "200 g (7 oz) butter": drop the second measure in brackets.
    text = text.replace(/^\([^)]*\)\s*/, "");
    text = text.replace(/^of\s+/i, "");
    if (!unit) {
      // "Prise(n)" and "clove(s)" count the same as "Prise" and "clove".
      const first = (text.split(" ")[0]?.toLowerCase() ?? "").replace(/\.$|\(\p{L}{1,2}\)$/u, "");
      unit = COUNT_WORDS.has(first) ? null : "piece";
    }
  }

  // Note after a comma or in brackets: "onion, finely chopped", "butter (softened)".
  let note: string | null = null;
  const comma = noteComma(text);
  if (comma > 0) {
    note = text.slice(comma + 1).trim() || null;
    text = text.slice(0, comma).trim();
  }
  const bracket = /\s*\(([^)]*)\)\s*$/.exec(text);
  if (bracket) {
    note = [bracket[1]!.trim(), note].filter(Boolean).join(", ") || null;
    text = text.slice(0, bracket.index).trim();
  }

  return { quantity, unit, name: text || raw.trim(), note };
}

/** Words that describe the size or state of what to buy, not what it is: "2 large onions" is onions. */
const DESCRIBING_WORDS = new Set(["large", "medium", "small", "big", "extra-large", "fresh", "ripe", "whole", "of"]);

/** "Tomatoes" to "tomato", "berries" to "berry": good enough for matching. */
export function singular(word: string): string {
  if (word.length <= 3) return word;
  if (word.endsWith("oes")) return word.slice(0, -2);
  if (word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (word.endsWith("ches") || word.endsWith("shes") || word.endsWith("sses")) return word.slice(0, -2);
  if (word.endsWith("s") && !word.endsWith("ss") && !word.endsWith("us")) return word.slice(0, -1);
  return word;
}

/**
 * Name used to merge shopping list lines: "Tomatoes" and "tomato" are the same
 * thing, and so are "2 cloves of garlic" and "1 clove garlic", or "1 large
 * onion" and "2 onions". Every word is made singular, and size words are left out.
 */
export function ingredientKey(name: string): string {
  const words = name.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const kept = words.filter((w) => !DESCRIBING_WORDS.has(w));
  return (kept.length > 0 ? kept : words).map(singular).join(" ");
}
