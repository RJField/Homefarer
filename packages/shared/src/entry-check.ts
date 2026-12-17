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

/** The known word a misspelt word most likely meant, or null when none is clearly closest. */
function closest(word: string, known: string[]): string | null {
  const max = word.length <= 5 ? 1 : 2;
  let best: string | null = null;
  let bestDistance = max + 1;
  let tie = false;
  for (const k of known) {
    if (Math.abs(k.length - word.length) > max) continue;
    const dist = distance(word, k);
    if (dist < bestDistance) [best, bestDistance, tie] = [k, dist, false];
    else if (dist === bestDistance && k !== best) tie = true;
  }
  return best && !tie ? best : null;
}

function matchCase(typed: string, word: string): string {
  return typed[0] === typed[0]?.toUpperCase() ? word.charAt(0).toUpperCase() + word.slice(1) : word;
}

/**
 * A corrected spelling for an item, or null when it looks fine or there's no
 * clear guess: "Banananas" gives "Bananas", "brocoli" gives "broccoli".
 * `alsoKnown` adds the family's own words, such as what's been on their lists.
 */
export function spellingSuggestion(text: string, alsoKnown: string[] = []): string | null {
  const extra = alsoKnown.flatMap((t) => t.toLowerCase().split(/[^\p{L}]+/u)).filter((w) => w.length > 0).map(singular);
  const known = new Set([...KNOWN, ...extra]);
  const words = [...KNOWN_LIST, ...extra.filter((w) => !KNOWN.has(w))];
  let changed = false;
  const fixed = text.replace(/\p{L}+/gu, (typed) => {
    const lower = typed.toLowerCase();
    if (lower.length < 4 || known.has(lower) || known.has(singular(lower))) return typed;
    const plural = singular(lower) !== lower;
    const guess = closest(plural ? singular(lower) : lower, words) ?? (plural ? closest(lower, words) : null);
    if (!guess) return typed;
    changed = true;
    return matchCase(typed, plural && !guess.endsWith("s") ? (guess.endsWith("y") ? `${guess.slice(0, -1)}ies` : `${guess}s`) : guess);
  });
  return changed && fixed !== text ? fixed : null;
}

/** An unticked line already on the list for the same thing: "Bananas" for "banana". */
export function findDuplicate<T extends { text: string; checked: boolean }>(text: string, items: T[]): T | null {
  const key = ingredientKey(text.replace(/\s*\(.*\)\s*$/, ""));
  return items.find((i) => !i.checked && ingredientKey(i.text.replace(/\s*\(.*\)\s*$/, "")) === key) ?? null;
}
