import { AISLE_WORDS } from "./aisles";
import { GROCERY_WORDS } from "./grocery-words";
import { ingredientKey, singular } from "./ingredients";

/**
 * Checks for things typed straight onto a list, without AI: stray symbols,
 * likely spelling mistakes ("Banananas") and lines already on the list.
 */

/** Removes stray symbols a slip of the finger leaves behind: "Bananas\" is "Bananas". */
export function tidyEntry(raw: string): string {
  return raw
    .replace(/[\\|`^~*_=<>{}[\]#@$]+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s,.;:!?'"-]+|[\s,.;:!?"-]+$/g, "")
    .trim();
}

/** Everyday words that go with groceries, beyond the items themselves. */
const OTHER_WORDS = (
  "oat almond soy soya coconut whole wholemeal wholegrain brown white red green yellow black dark light skimmed semi " +
  "free gluten lactose vegan organic smoked sliced grated diced minced chopped ground dried tinned canned frozen fresh " +
  "plain greek natural sparkling still double single sour sweet spicy hot mild salted unsalted raw cooked roast " +
  "chicken breast thigh fillet loin cutlet burger patty nugget stick wing leg roll sheet bag pack box bottle jar can tin " +
  "kitchen toilet paper towel washing liquid powder tablet capsule wipe baby dog cat bird food treat litter " +
  "cream cheese cracker cookie cake pie pastry dough pizza base lasagne lasagna sheet olive olives caper pickle gherkin " +
  "peanut cashew walnut hazelnut pecan pistachio seed sesame sunflower pumpkin chia flax raisin sultana date fig apricot " +
  "prune cranberry blackberry nectarine clementine satsuma tangerine grapefruit pomegranate papaya passion lychee " +
  "beetroot parsnip turnip swede artichoke okra chard watercress endive sprout brussels pak choi bok tofu tempeh seitan " +
  "hummus houmous pesto salsa guacamole dip gravy custard pudding jelly yoghurt kefir buttermilk ghee lard margarine spread " +
  "bagel wrap tortilla taco nacho popcorn pretzel sweet candy gum mint lolly sorbet lolly ice cube " +
  "orange apple lemon lime grape juice smoothie squash cordial tonic gin vodka rum whisky cider prosecco champagne " +
  "napkin plate cup straw candle match lighter bulb plaster vitamin paracetamol ibuprofen tampon pad razor floss mouthwash " +
  "lotion sunscreen cotton bud wool tea bag coffee bean pod filter milk"
).split(" ");

const KNOWN = new Set<string>(
  [...Object.values(AISLE_WORDS).flat(), ...OTHER_WORDS, ...GROCERY_WORDS].flatMap((p) => p.toLowerCase().split(/\s+/)).map(singular),
);
/** The everyday words, preferred when a typo is as close to them as to something rarer. */
const CORE = new Set<string>([...Object.values(AISLE_WORDS).flat(), ...OTHER_WORDS].flatMap((p) => p.toLowerCase().split(/\s+/)).map(singular));
/** English words, preferred over the German ones in the store sections when both are as close. */
const ENGLISH = new Set<string>([...OTHER_WORDS, ...GROCERY_WORDS].map(singular));
const KNOWN_LIST = [...KNOWN];

/** Edit distance where swapping two neighbouring letters counts as one. */
function distance(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0]![j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i]![j] = Math.min(d[i]![j]!, d[i - 2]![j - 2]! + 1);
    }
  }
  return d[a.length]![b.length]!;
}

/**
 * The known word a misspelt word most likely meant, or null when there's no
 * clear winner. The word is tried as typed, made singular, and with stray
 * trailing s's taken off ("Banansnss"). Longer words may be further off, and
 * everyday words win over rarer ones that are just as close.
 */
function closest(lower: string, known: string[], core: Set<string>): string | null {
  const variants = [...new Set([lower, singular(lower), lower.replace(/s+$/, "")])].filter((v) => v.length >= 3);
  const max = lower.length <= 5 ? 1 : lower.length <= 7 ? 2 : 3;
  let best: { word: string; score: number[] } | null = null;
  let tie = false;
  for (const k of known) {
    const isCore = core.has(k);
    // Only everyday words may be three edits away.
    const allowed = isCore ? max : Math.min(max, 2);
    let dist = Infinity;
    for (const v of variants) {
      if (Math.abs(k.length - v.length) > allowed) continue;
      dist = Math.min(dist, distance(v, k));
    }
    if (dist > allowed) continue;
    const score = [dist, isCore ? 0 : 1, ENGLISH.has(k) ? 0 : 1, k[0] === lower[0] ? 0 : 1, Math.abs(k.length - lower.length)];
    const cmp = best ? compare(score, best.score) : -1;
    if (cmp < 0) [best, tie] = [{ word: k, score }, false];
    else if (cmp === 0) tie = true;
  }
  return best && !tie ? best.word : null;
}

function compare(a: number[], b: number[]): number {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i]! - b[i]!;
  return 0;
}

function matchCase(typed: string, word: string): string {
  return typed[0] === typed[0]?.toUpperCase() ? word.charAt(0).toUpperCase() + word.slice(1) : word;
}

function plural(word: string): string {
  if (word.endsWith("s")) return word;
  if (/[^aeiou]y$/.test(word)) return `${word.slice(0, -1)}ies`;
  if (/(?:ch|sh|x)$/.test(word)) return `${word}es`;
  return `${word}s`;
}

/**
 * A corrected spelling for an item, or null when it looks fine or there's no
 * clear guess: "Banananas" and "Banansnss" give "Bananas", "brocoli" gives
 * "broccoli". `alsoKnown` adds the family's own words, such as what's been on
 * their lists or what they added under "Our words".
 */
export function spellingSuggestion(text: string, alsoKnown: string[] = []): string | null {
  const extra = alsoKnown.flatMap((t) => t.toLowerCase().split(/[^\p{L}]+/u)).filter((w) => w.length > 0).map(singular);
  const known = new Set([...KNOWN, ...extra]);
  const words = [...KNOWN_LIST, ...extra.filter((w) => !KNOWN.has(w))];
  // The family's own words count as everyday ones.
  const core = new Set([...CORE, ...extra]);
  let changed = false;
  const fixed = text.replace(/\p{L}+/gu, (typed) => {
    const lower = typed.toLowerCase();
    if (lower.length < 4 || known.has(lower) || known.has(singular(lower))) return typed;
    const guess = closest(lower, words, core);
    if (!guess) return typed;
    changed = true;
    // "Banansnss" looked like many: so is the answer.
    return matchCase(typed, lower.endsWith("s") ? plural(guess) : guess);
  });
  return changed && fixed !== text ? fixed : null;
}

/** An unticked line already on the list for the same thing: "Bananas" for "banana". */
export function findDuplicate<T extends { text: string; checked: boolean }>(text: string, items: T[]): T | null {
  const key = ingredientKey(text.replace(/\s*\(.*\)\s*$/, ""));
  return items.find((i) => !i.checked && ingredientKey(i.text.replace(/\s*\(.*\)\s*$/, "")) === key) ?? null;
}
