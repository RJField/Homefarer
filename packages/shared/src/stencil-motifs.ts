/**
 * The ingredient stencil library. Each motif is plain data: the words in an
 * ingredient's name that pick it, and the shapes that draw it.
 *
 * To add a motif, add one entry below:
 *  - `words`: lower-case words, matched as whole words with their plurals
 *    ("tomato" also matches "tomatoes", "berry" matches "berries"). End a
 *    word with "*" to match any word starting with it ("anchov*").
 *  - `shapes`: drawn centred on 0,0 within ±21 units, using only two colors:
 *    "s" is the stencil and "c" the cut-out lines (the band's own color).
 *    Paths use absolute commands only.
 *  - Put specific motifs before general ones: the first match wins.
 *  - `fallback: true` marks the broad catch-all motifs (grain, spice, veg,
 *    fruit, meat, dairy) that come after all the specific ones. Spices and
 *    pantry come early among them, so "chicken stock" is a jar, not meat.
 *
 * `pnpm test` checks every entry: colors, size, and that each of its words
 * really picks it rather than an earlier motif.
 */

export type MotifRole = "s" | "c";

export type MotifShape =
  | { tag: "path"; d: string; fill: MotifRole | "none"; stroke?: MotifRole; strokeWidth?: number }
  | { tag: "circle"; cx: number; cy: number; r: number; fill: MotifRole }
  | { tag: "ellipse"; cx: number; cy: number; rx: number; ry: number; fill: MotifRole }
  | { tag: "rect"; x: number; y: number; width: number; height: number; rx: number; fill: MotifRole };

export interface MotifDef {
  id: string;
  /** Shown in the coverage report. */
  label: string;
  words: readonly string[];
  /** A broad catch-all, used when nothing specific fits. */
  fallback?: boolean;
  shapes: readonly MotifShape[];
}

const p = (d: string, fill: MotifRole = "s"): MotifShape => ({ tag: "path", d, fill });
const line = (d: string, stroke: MotifRole, strokeWidth: number): MotifShape => ({ tag: "path", d, fill: "none", stroke, strokeWidth });
const circle = (cx: number, cy: number, r: number, fill: MotifRole = "s"): MotifShape => ({ tag: "circle", cx, cy, r, fill });
const ellipse = (cx: number, cy: number, rx: number, ry: number, fill: MotifRole = "s"): MotifShape => ({ tag: "ellipse", cx, cy, rx, ry, fill });
const rect = (x: number, y: number, width: number, height: number, rx: number, fill: MotifRole = "s"): MotifShape => ({ tag: "rect", x, y, width, height, rx, fill });

export const STENCIL_LIBRARY = [
  // --- Specific ingredients -------------------------------------------------
  {
    id: "garlic",
    label: "Garlic",
    words: ["garlic"],
    shapes: [p("M0 -16Q4 -8 11 -3Q14 11 0 13Q-14 11 -11 -3Q-4 -8 0 -16Z"), line("M0 -6V10M-5 -1Q-7 6 -3 10M5 -1Q7 6 3 10", "c", 1.6)],
  },
  {
    id: "onion",
    label: "Onion",
    words: ["onion", "shallot", "leek", "scallion"],
    shapes: [
      p("M0 -16Q3 -10 10 -6Q16 0 12 8Q6 14 0 14Q-6 14 -12 8Q-16 0 -10 -6Q-3 -10 0 -16Z"),
      line("M0 -8Q-6 1 0 12M0 -8Q6 1 0 12", "c", 1.6),
      line("M-3 14L-4 17M0 14V18M3 14L4 17", "s", 1.6),
    ],
  },
  {
    id: "lemon",
    label: "Lemon",
    words: ["lemon", "lime"],
    shapes: [circle(-17, 0, 3.5), circle(17, 0, 3.5), ellipse(0, 0, 17, 11.5), line("M-9 -4Q-3 -8 4 -7", "c", 2.2)],
  },
  {
    id: "citrus",
    label: "Citrus slice",
    words: ["orange", "grapefruit", "clementine", "mandarin", "citrus", "cucumber", "kiwi"],
    shapes: [circle(0, 0, 14), circle(0, 0, 10.5, "c"), line("M0 -11V11M-9.5 -5.5L9.5 5.5M9.5 -5.5L-9.5 5.5", "s", 2.4)],
  },
  {
    id: "pasta",
    label: "Pasta",
    words: ["pasta", "spaghetti", "rigatoni", "penne", "noodle", "macaroni", "fusilli", "linguine", "tagliatelle", "lasagn*", "orzo", "gnocchi", "ravioli", "tortellini"],
    shapes: [rect(-15, -6.5, 30, 13, 4), line("M-8 -3.5V3.5M-2.5 -3.5V3.5M3 -3.5V3.5M8.5 -3.5V3.5", "c", 1.8)],
  },
  {
    id: "cheese",
    label: "Cheese",
    words: ["cheese", "parmesan", "ricotta", "cheddar", "mozzarella", "feta", "halloumi", "gruyere", "pecorino", "butter", "mascarpone", "brie", "gouda", "paneer"],
    shapes: [p("M-17 10H17V-3L-17 -10Z"), circle(-6, 3, 2.8, "c"), circle(7, 1, 2, "c")],
  },
  {
    id: "tomato",
    label: "Tomato",
    words: ["tomato", "passata", "apple", "bell pepper", "red pepper", "green pepper", "yellow pepper", "sweet pepper", "radish"],
    shapes: [circle(0, 2, 13), line("M0 -10V-17", "s", 2.6), line("M-6 -8Q0 -4 6 -8", "c", 2), circle(-5, 0, 2.4, "c")],
  },
  {
    id: "carrot",
    label: "Carrot",
    words: ["carrot", "parsnip", "potato", "squash", "pumpkin", "sweet potato"],
    shapes: [
      p("M-12 -6Q-14 0 -12 6L16 1Q18 0 16 -1Z"),
      line("M-12 -3L-19 -9M-12 0H-20M-12 3L-19 9", "s", 2.4),
      line("M-5 -4V-1M3 -3V0M-1 2V4", "c", 1.6),
    ],
  },
  {
    id: "egg",
    label: "Egg",
    words: ["egg", "yolk"],
    shapes: [p("M-16 2Q-18 -10 -6 -12Q4 -16 12 -8Q19 -2 14 8Q6 15 -4 12Q-15 11 -16 2Z"), circle(1, 0, 6.5, "c"), circle(1, 0, 4)],
  },
  {
    id: "chili",
    label: "Chili",
    words: ["chili", "chilli", "chile", "jalape*", "cayenne", "paprika", "curry", "harissa", "sriracha", "gochujang"],
    shapes: [
      p("M-12 -8Q-14 4 0 8Q10 10 17 4Q6 4 -2 -2Q-6 -6 -6 -9Z"),
      line("M-9 -9Q-10 -14 -6 -16", "s", 2.4),
      line("M-8 -2Q-4 4 4 5", "c", 1.6),
    ],
  },
  {
    id: "mushroom",
    label: "Mushroom",
    words: ["mushroom", "porcini", "shiitake", "chanterelle"],
    shapes: [
      p("M-16 0Q-16 -14 0 -14Q16 -14 16 0Z"),
      rect(-5, 0, 10, 13, 3),
      line("M-13 0.5H13", "c", 1.6),
      circle(-6, -7, 2.2, "c"),
      circle(5, -9, 1.8, "c"),
      circle(9, -3.5, 1.5, "c"),
    ],
  },
  {
    id: "fish",
    label: "Fish",
    words: ["fish", "salmon", "tuna", "cod", "prawn", "shrimp", "anchov*", "sardine", "mackerel", "haddock", "trout", "seafood", "mussel", "clam", "squid"],
    shapes: [p("M-15 0Q-4 -11 8 -5L16 -11V11L8 5Q-4 11 -15 0Z"), circle(-8, -2, 1.8, "c"), line("M-3 -5Q0 0 -3 5", "c", 1.6)],
  },
  {
    id: "bread",
    label: "Bread",
    words: ["bread", "flour", "baguette", "toast", "bun", "tortilla", "dough", "yeast", "pita", "naan", "brioche", "breadcrumb", "sourdough", "puff pastry", "pastry"],
    shapes: [p("M-17 9V-2Q-17 -12 -6 -12H6Q17 -12 17 -2V9Z"), line("M-9 -6L-4 -1M-1 -7L4 -2M7 -7L11 -3", "c", 2)],
  },
  {
    id: "pea",
    label: "Peas and beans",
    words: ["pea", "bean", "chickpea", "lentil", "edamame", "green bean"],
    shapes: [
      p("M-17 2Q-10 -9 4 -8Q15 -7 17 -2Q8 6 -6 6Q-14 6 -17 2Z"),
      ellipse(0, -1, 12, 4.2, "c"),
      circle(-7, -1, 3),
      circle(0, -1.2, 3),
      circle(7, -1.4, 3),
    ],
  },
  {
    id: "leaf",
    label: "Herbs and leaves",
    words: [
      "spinach", "basil", "herb", "parsley", "cilantro", "coriander", "lettuce", "kale", "mint", "salad", "thyme", "rosemary",
      "oregano", "dill", "sage", "leaves", "greens", "cabbage", "rocket", "arugula", "chard", "bay", "chive", "tarragon", "watercress",
    ],
    shapes: [p("M-18 0Q0 -14 18 0Q0 14 -18 0Z"), line("M-12 0H13M-3 0L2 -5M5 0L9 -4M-3 0L2 5", "c", 1.8)],
  },

  // --- Broad catch-alls, after every specific motif --------------------------
  {
    id: "grain",
    label: "Grains",
    fallback: true,
    words: ["rice", "oat", "oatmeal", "quinoa", "couscous", "barley", "bulgur", "polenta", "wheat", "grain", "cornmeal", "semolina", "millet", "farro"],
    shapes: [
      line("M0 17V-12", "s", 2.2),
      ellipse(0, -15, 2.8, 4.2),
      ellipse(-4.2, -9, 2.8, 4.2),
      ellipse(4.2, -6, 2.8, 4.2),
      ellipse(-4.2, -2, 2.8, 4.2),
      ellipse(4.2, 1, 2.8, 4.2),
      ellipse(-4.2, 5, 2.8, 4.2),
    ],
  },
  {
    id: "spice",
    label: "Spices and pantry",
    fallback: true,
    words: [
      "salt", "pepper", "peppercorn", "cumin", "cinnamon", "nutmeg", "turmeric", "ginger", "spice", "vanilla", "cardamom", "clove",
      "mustard", "sugar", "honey", "syrup", "oil", "vinegar", "sauce", "stock", "broth", "soy", "miso", "tahini", "seasoning",
      "allspice", "saffron", "star anise", "baking powder", "baking soda", "cocoa", "chocolate", "jam",
    ],
    shapes: [
      rect(-10, -9, 20, 25, 5),
      rect(-8, -16, 16, 6, 2),
      line("M-4 -13H4", "c", 1.4),
      rect(-7, 0, 14, 9, 2, "c"),
      circle(-3, -4, 1.2, "c"),
      circle(3, -4, 1.2, "c"),
    ],
  },
  {
    id: "veg",
    label: "Vegetables",
    fallback: true,
    words: [
      "vegetable", "veg", "veggie", "broccoli", "broccolini", "cauliflower", "courgette", "zucchini", "aubergine", "eggplant",
      "celery", "asparagus", "beet", "beetroot", "corn", "sweetcorn", "fennel", "artichoke", "okra", "turnip", "celeriac",
      "brussels sprout", "capsicum",
    ],
    shapes: [
      circle(-7, -6, 7),
      circle(1, -10, 7.5),
      circle(8, -4, 7),
      circle(0, -3, 7),
      p("M-4 2H4L5 16H-5Z"),
      line("M0 2L-6 -4M0 2L6 -2", "s", 2.4),
      line("M-4 -9Q-2 -11 0 -9M4 -7Q6 -9 8 -7", "c", 1.4),
    ],
  },
  {
    id: "fruit",
    label: "Fruit",
    fallback: true,
    words: [
      "fruit", "berry", "strawberry", "raspberry", "blueberry", "blackberry", "cranberry", "cherry", "banana", "pear", "peach",
      "plum", "grape", "mango", "pineapple", "apricot", "fig", "date", "raisin", "sultana", "pomegranate", "melon", "watermelon",
      "nectarine", "rhubarb",
    ],
    shapes: [
      line("M0 -16Q-2 -6 -7 2M0 -16Q4 -6 8 0", "s", 1.8),
      p("M0 -16Q6 -19 10 -15Q5 -13 0 -16Z"),
      circle(-7, 7, 7.5),
      circle(8, 6, 7.5),
      circle(-9, 5, 2, "c"),
      circle(6, 4, 2, "c"),
    ],
  },
  {
    id: "meat",
    label: "Meat",
    fallback: true,
    words: [
      "chicken", "beef", "pork", "lamb", "bacon", "sausage", "mince", "ham", "turkey", "duck", "steak", "chorizo", "prosciutto",
      "pancetta", "veal", "venison", "meatball", "salami", "meat", "drumstick", "thigh",
    ],
    shapes: [
      p("M-16 -2Q-17 -13 -6 -14Q6 -15 8 -4Q9 4 2 7L-8 6Q-15 5 -16 -2Z"),
      rect(1, 3, 12, 4.5, 2),
      circle(14, 2.5, 3.2),
      circle(14, 8, 3.2),
      line("M-10 -6Q-6 -10 -1 -9", "c", 1.8),
    ],
  },
  {
    id: "dairy",
    label: "Milk and cream",
    fallback: true,
    words: ["milk", "cream", "yoghurt", "yogurt", "buttermilk", "kefir", "creme fraiche", "crème fraîche", "custard", "dairy"],
    shapes: [
      p("M-7 -16H7V-11L11 -5V15Q11 17 9 17H-9Q-11 17 -11 15V-5L-7 -11Z"),
      rect(-8, -18, 16, 3.5, 1.5),
      rect(-7, 0, 14, 9, 2, "c"),
      line("M-4 4.5H4", "s", 1.6),
    ],
  },
] as const satisfies readonly MotifDef[];

export type StencilMotif = (typeof STENCIL_LIBRARY)[number]["id"];
export const STENCIL_MOTIFS = STENCIL_LIBRARY.map((m) => m.id) as StencilMotif[];

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** "tomato" -> tomato(es)?, "berry" -> berry|berries, "anchov*" -> anchov…, all as whole words. */
function wordPattern(word: string): string {
  if (word.endsWith("*")) return `${escapeRe(word.slice(0, -1))}\\p{L}*`;
  const w = escapeRe(word);
  if (word.endsWith("y")) return `(?:${w}|${escapeRe(word.slice(0, -1))}ies)`;
  return `${w}(?:s|es)?`;
}

const MATCHERS = STENCIL_LIBRARY.map((m) => ({
  motif: m,
  re: new RegExp(`(?<![\\p{L}])(?:${m.words.map(wordPattern).join("|")})(?![\\p{L}])`, "u"),
}));

export interface MotifMatch {
  motif: StencilMotif;
  /** Matched only a broad catch-all motif. */
  fallback: boolean;
}

/** Which motif draws this ingredient, or null when nothing in the library fits. */
export function matchMotif(ingredient: string): MotifMatch | null {
  const name = ingredient.toLowerCase();
  for (const { motif, re } of MATCHERS) {
    if (re.test(name)) return { motif: motif.id, fallback: "fallback" in motif && motif.fallback === true };
  }
  return null;
}

export interface StencilCoverage {
  /** Ingredients that only got a broad catch-all motif, most common first. */
  fallback: { name: string; count: number; motif: StencilMotif }[];
  /** Ingredients with no motif at all, most common first. */
  unmatched: { name: string; count: number }[];
  /** How many ingredient lines each motif draws. */
  byMotif: Partial<Record<StencilMotif, number>>;
  total: number;
}

/**
 * Which ingredients the library draws well, which only get a catch-all and
 * which it misses. Feed it every ingredient name in the cookbook (repeats
 * included) to see which motif is worth drawing next.
 */
export function stencilCoverage(names: Iterable<string>): StencilCoverage {
  const counts = new Map<string, number>();
  for (const raw of names) {
    const name = raw.trim().toLowerCase().replace(/\s+/g, " ");
    if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  const fallback: StencilCoverage["fallback"] = [];
  const unmatched: StencilCoverage["unmatched"] = [];
  const byMotif: StencilCoverage["byMotif"] = {};
  let total = 0;
  for (const [name, count] of counts) {
    total += count;
    const m = matchMotif(name);
    if (!m) unmatched.push({ name, count });
    else {
      byMotif[m.motif] = (byMotif[m.motif] ?? 0) + count;
      if (m.fallback) fallback.push({ name, count, motif: m.motif });
    }
  }
  const order = (a: { name: string; count: number }, b: { name: string; count: number }) => b.count - a.count || a.name.localeCompare(b.name);
  return { fallback: fallback.sort(order), unmatched: unmatched.sort(order), byMotif, total };
}
