import { isCounted, parseUnit, type Unit } from "./units";

/**
 * Reads one recipe ingredient line into parts, without AI:
 * "1 1/2 cups flour, sifted" -> 1.5 cup, "flour", note "sifted", and
 * "2 x 400 g tins chickpeas" -> 2 can, "chickpeas", note "400 g each".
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

/** Words that only count things, like "2 cloves garlic", for telling them from the thing itself. */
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

const SIZE = String.raw`(\d+(?:[.,]\d+)?)\s*-?\s*(g|kg|ml|l|oz|ounces?|lb)\b\.?`;
const CONTAINER = String.raw`(cans?|tins?|jars?|packets?|dosen?|packung(?:en)?|becher)\b`;
/** "x 400g tins", "(14 oz) can", "14-ounce can": how big each one is, before the container. */
const SIZE_FIRST = new RegExp(String.raw`^(?:[x×]\s*)?\(?\s*${SIZE}\s*(?:\/[^)]*)?\)?\s*${CONTAINER}`, "i");
/** "tin (400 g)" or "tin (400 g / 14 oz)": after it. */
const SIZE_AFTER = new RegExp(String.raw`^${CONTAINER}\s*\(\s*${SIZE}\s*(?:\/[^)]*)?\)`, "i");
const ONE_CONTAINER = new RegExp(`^${CONTAINER}`, "i");

/** Containers of a known size at the start of a line, whose number is `count`: the unit, the size and what's left. */
function readContainer(text: string, count: number): { quantity: number; unit: Unit; size: string; rest: string } | null {
  let m = SIZE_FIRST.exec(text);
  if (m) return { quantity: count, unit: parseUnit(m[3]!)!, size: `${m[1]} ${parseUnit(m[2]!)}`, rest: text.slice(m[0].length) };
  m = SIZE_AFTER.exec(text);
  if (m) return { quantity: count, unit: parseUnit(m[1]!)!, size: `${m[2]} ${parseUnit(m[3]!)}`, rest: text.slice(m[0].length) };
  // "400g tin tomatoes": one tin, and the number was its size.
  const size = /^-?\s*(g|kg|ml|l|oz|ounces?|lb)\b\.?\s*/i.exec(text);
  m = size && ONE_CONTAINER.exec(text.slice(size[0].length));
  if (!size || !m) return null;
  return { quantity: 1, unit: parseUnit(m[1]!)!, size: `${count} ${parseUnit(size[1]!)}`, rest: text.slice(size[0].length + m[0].length) };
}

/** Sizes of a measure rather than of the thing: "1 heaped tbsp", "a small bunch". */
const MEASURE_SIZE = /^(heaped|heaping|level|scant|generous|rounded|large|small|medium|big)\s+(?=(\p{L}+))/iu;
/** Counting words that also come last: "2 garlic cloves", "3 celery stalks". "6 whole cloves" are the spice. */
const LAST_WORD = /^(?!(?:whole|dried|ground|fresh|large|small)\s\S+$)(.+)\s(cloves?|stalks?|sprigs?|bunch(?:es)?)$/i;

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

  const notes: string[] = [];
  const container = quantity !== null ? readContainer(text, quantity) : null;
  if (container?.rest.trim()) {
    ({ quantity, unit } = container);
    notes.push(quantity === 1 ? container.size : `${container.size} each`);
    text = container.rest.trim().replace(/^of\s+/i, "");
  } else if (quantity !== null) {
    const sized = MEASURE_SIZE.exec(text);
    const measured = sized ? parseUnit(sized[2]!) : null;
    if (sized && measured && measured !== "piece") {
      notes.push(sized[1]!.toLowerCase());
      text = text.slice(sized[0].length);
    }
    // Unit right after the number: "200g", "2 cups", "1 fl oz", "3 Tbsp."
    const unitMatch = /^(fl\.? ?oz|\p{L}+\.?)(?=\s|$|,|\()/u.exec(text);
    if (unitMatch) {
      const u = parseUnit(unitMatch[1]!.replace("fl. oz", "fl oz"));
      const rest = text.slice(unitMatch[0].length).trim();
      // "5 cloves" on its own is the spice, not a count of something.
      if (u && (!isCounted(u) || rest.replace(/^\([^)]*\)/, ""))) {
        unit = u;
        text = rest;
      }
    }
    // "200 g (7 oz) butter": drop the second measure in brackets.
    text = text.replace(/^\([^)]*\)\s*/, "");
    text = text.replace(/^of\s+/i, "");
    unit ??= "piece";
  }

  // Note after a comma or in brackets: "onion, finely chopped", "butter (softened)".
  const sizes = notes.length;
  const comma = noteComma(text);
  if (comma > 0) {
    notes.push(text.slice(comma + 1).trim());
    text = text.slice(0, comma).trim();
  }
  const bracket = /\s*\(([^)]*)\)\s*$/.exec(text);
  if (bracket) {
    notes.splice(sizes, 0, bracket[1]!.trim());
    text = text.slice(0, bracket.index).trim();
  }
  const last = unit === "piece" ? LAST_WORD.exec(text) : null;
  if (last) {
    text = last[1]!;
    unit = parseUnit(last[2]!);
  }

  return { quantity, unit, name: text || raw.trim(), note: notes.filter(Boolean).join(", ") || null };
}

/** Household names that fit what's being typed on an ingredient line, best first. None once the name is complete. */
export function nameIdeas(known: readonly string[], typed: string, max = 4): string[] {
  const text = typed.trim().toLowerCase();
  if (text.length < 2 || known.some((n) => ingredientKey(n) === ingredientKey(text))) return [];
  const starts = known.filter((n) => n.toLowerCase().startsWith(text));
  const inside = known.filter((n) => !starts.includes(n) && n.toLowerCase().includes(` ${text}`));
  return [...starts, ...inside].slice(0, max);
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
