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

// Shapes a few motifs repeat: a little cube, a seed, a star.
const cube = (cx: number, cy: number, a: number): MotifShape[] => {
  const h = a / 2;
  return [
    p(`M${cx} ${cy - a}L${cx + a} ${cy - h}L${cx} ${cy}L${cx - a} ${cy - h}Z`),
    p(`M${cx - a} ${cy - h + 1.4}L${cx - 0.7} ${cy + 1.2}V${cy + a + 0.6}L${cx - a} ${cy + h + 1.2}Z`),
    p(`M${cx + a} ${cy - h + 1.4}L${cx + 0.7} ${cy + 1.2}V${cy + a + 0.6}L${cx + a} ${cy + h + 1.2}Z`),
  ];
};
const seed = (x: number, y: number): MotifShape[] => [
  p(`M${x} ${y - 7.5}Q${x + 4.6} ${y - 2} ${x + 3.6} ${y + 4.5}Q${x} ${y + 8} ${x - 3.6} ${y + 4.5}Q${x - 4.6} ${y - 2} ${x} ${y - 7.5}Z`),
  line(`M${x} ${y - 4}V${y + 5}`, "c", 1.3),
];
const round1 = (n: number) => Math.round(n * 10) / 10;
const starPath = (points: number, outer: number, inner: number): string => {
  const pts: string[] = [];
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 ? inner : outer;
    const a = (Math.PI * i) / points - Math.PI / 2;
    pts.push(`${round1(Math.cos(a) * r)} ${round1(Math.sin(a) * r)}`);
  }
  return `M${pts.join("L")}Z`;
};
/** `count` dots in a ring rx by ry across. */
const ring = (count: number, rx: number, ry: number, dot: number, fill: MotifRole): MotifShape[] =>
  Array.from({ length: count }, (_, i) => {
    const a = (2 * Math.PI * i) / count - Math.PI / 2;
    return circle(round1(Math.cos(a) * rx), round1(Math.sin(a) * ry), dot, fill);
  });
const bacon = (dy: number): MotifShape[] => [
  p(`M-17 ${-4 + dy}Q-11 ${-10 + dy} -5 ${-4 + dy}Q1 ${2 + dy} 7 ${-4 + dy}Q13 ${-10 + dy} 17 ${-4 + dy}V${2 + dy}Q13 ${-4 + dy} 7 ${2 + dy}Q1 ${8 + dy} -5 ${2 + dy}Q-11 ${-4 + dy} -17 ${2 + dy}Z`),
  line(`M-17 ${-1 + dy}Q-11 ${-7 + dy} -5 ${-1 + dy}Q1 ${5 + dy} 7 ${-1 + dy}Q13 ${-7 + dy} 17 ${-1 + dy}`, "c", 1.3),
];

export const STENCIL_LIBRARY = [
  // --- Specific ingredients -------------------------------------------------
  // Liquids first, so "chicken stock" is a pot and "olive oil" a bottle, not chicken or olives.
  {
    id: "stock",
    label: "Stock and broth",
    words: ["stock", "broth", "bouillon", "dashi", "stock cube"],
    shapes: [
      rect(-13, -6, 26, 20, 3),
      rect(-15, -10, 30, 4, 2),
      rect(-3, -14, 6, 4.5, 1.5),
      rect(-18, -3, 6, 3.5, 1.5),
      rect(12, -3, 6, 3.5, 1.5),
      line("M-9 3Q-6 0 -3 3Q0 6 3 3Q6 0 9 3", "c", 1.6),
    ],
  },
  {
    id: "oil",
    label: "Oil and vinegar",
    words: ["oil", "olive oil", "vinegar", "balsamic"],
    shapes: [
      p("M-3 -16H3V-10Q9 -6 9 2V15Q9 17 7 17H-7Q-9 17 -9 15V2Q-9 -6 -3 -10Z"),
      rect(-4, -20, 8, 4.5, 1.5),
      p("M0 1Q4.5 6 4.5 9Q4.5 13 0 13Q-4.5 13 -4.5 9Q-4.5 6 0 1Z", "c"),
    ],
  },
  {
    id: "wine",
    label: "Wine",
    words: ["wine", "sherry", "vermouth", "prosecco", "champagne", "marsala", "beer", "cider", "ale", "stout"],
    shapes: [
      p("M-9 -17H9Q11 -4 0 2Q-11 -4 -9 -17Z"),
      rect(-1.2, 1, 2.4, 13, 1),
      ellipse(0, 15, 8, 2.4),
      line("M-9.6 -9H9.6", "c", 1.6),
      line("M-5 -6Q-5 -2 -2 0", "c", 1.4),
    ],
  },
  {
    id: "garlic",
    label: "Garlic",
    words: ["garlic"],
    shapes: [p("M0 -16Q4 -8 11 -3Q14 11 0 13Q-14 11 -11 -3Q-4 -8 0 -16Z"), line("M0 -6V10M-5 -1Q-7 6 -3 10M5 -1Q7 6 3 10", "c", 1.6)],
  },
  {
    id: "leek",
    label: "Leeks and spring onions",
    words: ["leek", "scallion", "spring onion", "green onion", "lemongrass"],
    shapes: [
      p("M-10 -18L-4 -19L-1 -3H-5Z"),
      p("M-1 -21H2.5L2.5 -3H-1Z"),
      p("M11 -18L15 -15L5 -2L2 -4Z"),
      rect(-5, -3, 10, 17, 3.5),
      line("M-5 1H5", "c", 1.4),
      line("M-3 14L-5 19M0 14V20M3 14L5 19", "s", 1.4),
    ],
  },
  {
    id: "onion",
    label: "Onion",
    words: ["onion", "shallot"],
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
    words: ["orange", "grapefruit", "clementine", "mandarin", "citrus", "satsuma", "tangerine", "yuzu"],
    shapes: [circle(0, 0, 14), circle(0, 0, 10.5, "c"), line("M0 -11V11M-9.5 -5.5L9.5 5.5M9.5 -5.5L-9.5 5.5", "s", 2.4)],
  },
  {
    id: "noodles",
    label: "Noodles",
    words: ["noodle", "ramen", "udon", "soba", "vermicelli", "rice stick"],
    shapes: [
      p("M-17 0H17Q16 14 0 16Q-16 14 -17 0Z"),
      line("M-17 0H17", "c", 1.6),
      line("M-6 -15Q-8 -11 -6 -7Q-4 -3 -6 1M-1 -15Q-3 -11 -1 -7Q1 -3 -1 1M4 -15Q2 -11 4 -7Q6 -3 4 1", "s", 1.6),
      line("M-12 -17L18 -13M-12 -13.5L18 -10", "s", 1.8),
      line("M-10 6Q0 10 10 6", "c", 1.4),
    ],
  },
  {
    id: "pasta",
    label: "Pasta",
    words: ["pasta", "spaghetti", "rigatoni", "penne", "macaroni", "fusilli", "linguine", "tagliatelle", "lasagn*", "orzo", "gnocchi", "ravioli", "tortellini", "pappardelle", "farfalle"],
    shapes: [rect(-15, -6.5, 30, 13, 4), line("M-8 -3.5V3.5M-2.5 -3.5V3.5M3 -3.5V3.5M8.5 -3.5V3.5", "c", 1.8)],
  },
  {
    id: "cheese",
    label: "Cheese",
    words: ["cheese", "parmesan", "ricotta", "cheddar", "mozzarella", "feta", "halloumi", "gruyere", "pecorino", "mascarpone", "brie", "gouda", "paneer", "burrata", "camembert", "emmental", "manchego"],
    shapes: [p("M-17 10H17V-3L-17 -10Z"), circle(-6, 3, 2.8, "c"), circle(7, 1, 2, "c")],
  },
  {
    id: "tomato",
    label: "Tomato",
    words: ["tomato", "passata"],
    shapes: [circle(0, 2, 13), line("M0 -10V-17", "s", 2.6), line("M-6 -8Q0 -4 6 -8", "c", 2), circle(-5, 0, 2.4, "c")],
  },
  {
    id: "carrot",
    label: "Carrot",
    words: ["carrot", "parsnip"],
    shapes: [
      p("M-12 -6Q-14 0 -12 6L16 1Q18 0 16 -1Z"),
      line("M-12 -3L-19 -9M-12 0H-20M-12 3L-19 9", "s", 2.4),
      line("M-5 -4V-1M3 -3V0M-1 2V4", "c", 1.6),
    ],
  },
  {
    id: "potato",
    label: "Potato",
    words: ["potato", "sweet potato", "yam", "new potato"],
    shapes: [
      p("M-16 -1Q-17 -10 -7 -11Q1 -12 8 -9Q17 -6 16 3Q15 11 5 11Q-3 12 -10 9Q-16 6 -16 -1Z"),
      circle(-8, -3, 1.5, "c"),
      circle(3, -6, 1.3, "c"),
      circle(9, 3, 1.5, "c"),
      circle(-2, 5, 1.2, "c"),
      line("M-11 -7Q-6 -9 -2 -8.5", "c", 1.4),
    ],
  },
  {
    id: "seed",
    label: "Seeds",
    words: ["seed", "sesame", "chia", "flaxseed", "linseed", "poppy", "pepita", "caraway"],
    shapes: [...seed(-9, -8), ...seed(6, -10), ...seed(-1, 5), ...seed(12, 6), ...seed(-12, 11)],
  },
  {
    id: "pumpkin",
    label: "Pumpkin and squash",
    words: ["pumpkin", "squash", "butternut", "gourd"],
    shapes: [
      ellipse(-7, 4, 9, 11.5),
      ellipse(7, 4, 9, 11.5),
      ellipse(0, 4, 8, 12.5),
      line("M-4 -7Q-8 4 -4 15.5M4 -7Q8 4 4 15.5", "c", 1.6),
      p("M-2 -7L-1 -14Q2 -18 6 -16L5 -14Q2 -15 2 -12L2 -7Z"),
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
    words: ["chili", "chilli", "chile", "jalape*", "cayenne", "paprika", "curry", "harissa", "sriracha", "gochujang", "red pepper flake*"],
    shapes: [
      p("M-12 -8Q-14 4 0 8Q10 10 17 4Q6 4 -2 -2Q-6 -6 -6 -9Z"),
      line("M-9 -9Q-10 -14 -6 -16", "s", 2.4),
      line("M-8 -2Q-4 4 4 5", "c", 1.6),
    ],
  },
  {
    id: "bellpepper",
    label: "Bell pepper",
    words: ["bell pepper", "red pepper", "green pepper", "yellow pepper", "sweet pepper", "capsicum", "pimento", "pimiento"],
    shapes: [
      p("M-12 -6Q-14 -10 -8 -10Q-4 -8 0 -10Q4 -8 8 -10Q14 -10 12 -6Q15 4 11 12Q8 16 4 13Q0 16 -4 13Q-8 16 -11 12Q-15 4 -12 -6Z"),
      p("M-1.5 -9Q-2 -15 3 -17L4.5 -15Q1 -14 1.5 -9Z"),
      line("M-4 -6Q-6 3 -4 12M4 -6Q6 3 4 12", "c", 1.4),
    ],
  },
  {
    id: "salt",
    label: "Salt and pepper",
    words: ["salt", "pepper", "peppercorn", "seasoning", "sea salt"],
    shapes: [
      p("M-15 -6Q-15 -13 -8.5 -13Q-2 -13 -2 -6V15H-15Z"),
      circle(-11, -9, 0.9, "c"),
      circle(-8.5, -11, 0.9, "c"),
      circle(-6, -9, 0.9, "c"),
      circle(-8.5, -7.5, 0.9, "c"),
      line("M-15 -3H-2", "c", 1.4),
      p("M3 15H15L14 4Q17 0 14 -4L12 -9H6L4 -4Q1 0 4 4Z"),
      circle(9, -12, 2.6),
      line("M3.5 -1H14.5", "c", 1.4),
    ],
  },
  {
    id: "mushroom",
    label: "Mushroom",
    words: ["mushroom", "porcini", "shiitake", "chanterelle", "portobello", "oyster mushroom"],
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
    id: "shrimp",
    label: "Prawns",
    words: ["prawn", "shrimp", "crab", "lobster", "crayfish", "langoustine"],
    shapes: [
      line("M6 -9Q-10 -14 -11 0Q-11 10 2 10", "s", 8),
      p("M4 -13.5Q13 -15 15 -8Q12 -4 4 -5Z"),
      p("M1 7L9 3L8.5 9L15 12L2 14Z"),
      line("M-2 -15L-1 -6M-10 -8L-4 -4M-16 1H-7M-10 11L-5 6", "c", 1.4),
      circle(10, -10, 1.2, "c"),
      line("M13 -12L19 -18M15 -9L20 -12", "s", 1.2),
    ],
  },
  {
    id: "shell",
    label: "Shellfish",
    words: ["mussel", "clam", "oyster", "scallop", "cockle", "shellfish", "vongole"],
    shapes: [
      p("M0 11L-15 -3Q-15 -8 -12 -10Q-10 -14 -6 -13Q-3 -16 0 -14Q3 -16 6 -13Q10 -14 12 -10Q15 -8 15 -3Z"),
      p("M-5 9H5L4 15H-4Z"),
      line("M0 9V-12M0 9L-6 -11M0 9L6 -11M0 9L-11 -6M0 9L11 -6", "c", 1.4),
    ],
  },
  {
    id: "fish",
    label: "Fish",
    words: ["fish", "salmon", "tuna", "cod", "anchov*", "sardine", "mackerel", "haddock", "trout", "seafood", "squid", "sea bass", "halibut", "tilapia", "hake", "pollock", "herring", "monkfish"],
    shapes: [p("M-15 0Q-4 -11 8 -5L16 -11V11L8 5Q-4 11 -15 0Z"), circle(-8, -2, 1.8, "c"), line("M-3 -5Q0 0 -3 5", "c", 1.6)],
  },
  {
    id: "almond",
    label: "Almonds",
    words: ["almond", "marzipan"],
    shapes: [
      p("M-6 -16Q2 -9 1 0Q0 9 -6 9Q-12 9 -13 0Q-13 -9 -6 -16Z"),
      p("M8 -8Q15 -1 14 7Q13 15 8 15Q2 15 1 7Q1 -1 8 -8Z"),
      line("M-8 -8Q-9 -2 -8 4M-4 -6Q-3 0 -4 5M7 0Q6 5 7 10M10 1Q11 6 10 11", "c", 1.2),
    ],
  },
  {
    id: "peanut",
    label: "Peanuts",
    words: ["peanut", "groundnut", "peanut butter"],
    shapes: [
      p("M0 -16Q8 -16 8 -8Q8 -3 6 -0.5Q9 2.5 9 8Q9 16 0 16Q-9 16 -9 8Q-9 2.5 -6 -0.5Q-8 -3 -8 -8Q-8 -16 0 -16Z"),
      circle(-3, -10, 1, "c"),
      circle(3, -10, 1, "c"),
      circle(0, -6, 1, "c"),
      circle(-4, 6, 1, "c"),
      circle(4, 6, 1, "c"),
      circle(0, 10, 1, "c"),
      circle(-4, 12, 1, "c"),
      circle(4, 12, 1, "c"),
    ],
  },
  {
    id: "nut",
    label: "Nuts",
    words: ["nut", "walnut", "pecan", "hazelnut", "cashew", "pistachio", "macadamia", "pine nut", "chestnut", "brazil nut"],
    shapes: [
      ellipse(0, 0, 13, 15),
      line("M0 -15V15", "c", 1.8),
      line("M-7 -9Q-4 -6 -7 -3Q-10 0 -7 3Q-4 6 -7 9M7 -9Q4 -6 7 -3Q10 0 7 3Q4 6 7 9", "c", 1.4),
    ],
  },
  {
    id: "coconut",
    label: "Coconut",
    words: ["coconut", "coconut milk", "coconut cream"],
    shapes: [
      circle(5, -7, 10),
      circle(2, -11, 1.6, "c"),
      circle(8, -11, 1.6, "c"),
      circle(5, -6.5, 1.6, "c"),
      line("M-19 -1.2H19", "c", 2.4),
      p("M-17 0A17 17 0 0 0 17 0Z"),
      line("M-13 0A13 13 0 0 0 13 0", "c", 1.8),
    ],
  },
  {
    id: "chocolate",
    label: "Chocolate",
    words: ["chocolate", "cocoa", "cacao", "chocolate chip"],
    shapes: [
      p("M-15 -10H15V3L8 10H-15Z"),
      line("M-5 -10V10M5 -10V7M-15 0H15", "c", 1.8),
      line("M-12 -7H-8M-2 -7H2M8 -7H12", "c", 1.2),
      p("M12 8L17 5L18 11L13 13Z"),
    ],
  },
  {
    id: "flatbread",
    label: "Flatbread",
    words: ["tortilla", "pita", "naan", "flatbread", "chapati", "roti", "wrap", "lavash", "taco"],
    shapes: [
      p("M-16 0Q-16 -15 0 -16Q15 -16 16 0Q16 15 0 16Q-15 15 -16 0Z"),
      circle(-7, -6, 2, "c"),
      circle(5, -8, 1.5, "c"),
      circle(8, 4, 2.1, "c"),
      circle(-3, 7, 1.5, "c"),
      circle(-10, 4, 1.2, "c"),
      circle(1, -1, 1.2, "c"),
      circle(10, -3, 1, "c"),
      circle(3, 11, 1, "c"),
    ],
  },
  {
    id: "flour",
    label: "Flour",
    words: ["flour", "cornflour", "cornstarch", "starch", "self-raising", "arrowroot"],
    shapes: [
      p("M-12 -10Q-9 -15 -6 -12Q0 -16 6 -12Q9 -15 12 -10L14 12Q14 16 10 16H-10Q-14 16 -14 12Z"),
      line("M-11 -8Q0 -5 11 -8", "c", 1.6),
      line("M0 12V-1", "c", 1.3),
      ellipse(-2.2, 1.5, 1.4, 2.4, "c"),
      ellipse(2.2, 1.5, 1.4, 2.4, "c"),
      ellipse(-2.2, 6, 1.4, 2.4, "c"),
      ellipse(2.2, 6, 1.4, 2.4, "c"),
      ellipse(0, -2, 1.3, 2.2, "c"),
    ],
  },
  {
    id: "bread",
    label: "Bread",
    words: ["bread", "baguette", "toast", "bun", "dough", "yeast", "brioche", "breadcrumb", "sourdough", "puff pastry", "pastry", "panko", "ciabatta", "focaccia", "croissant"],
    shapes: [p("M-17 9V-2Q-17 -12 -6 -12H6Q17 -12 17 -2V9Z"), line("M-9 -6L-4 -1M-1 -7L4 -2M7 -7L11 -3", "c", 2)],
  },
  {
    id: "corn",
    label: "Sweetcorn",
    words: ["corn", "sweetcorn", "maize", "corn on the cob"],
    shapes: [
      ellipse(0, -3, 7, 15),
      line("M-2.5 -16V8M2.5 -16V8", "c", 1.2),
      line("M-6 -11H6M-7 -6H7M-7 -1H7M-6 4H6", "c", 1.2),
      p("M-1 17Q-14 12 -12 -7Q-8 5 -1 9Z"),
      p("M1 17Q14 12 12 -7Q8 5 1 9Z"),
    ],
  },
  {
    id: "pea",
    label: "Peas and beans",
    words: ["pea", "bean", "chickpea", "lentil", "edamame", "green bean", "butter bean", "kidney bean"],
    shapes: [
      p("M-17 2Q-10 -9 4 -8Q15 -7 17 -2Q8 6 -6 6Q-14 6 -17 2Z"),
      ellipse(0, -1, 12, 4.2, "c"),
      circle(-7, -1, 3),
      circle(0, -1.2, 3),
      circle(7, -1.4, 3),
    ],
  },
  {
    id: "butter",
    label: "Butter",
    words: ["butter", "ghee", "margarine"],
    shapes: [
      p("M-15 -7L-11 -12H17L13 -7Z"),
      rect(-15, -6, 28, 12, 1.5),
      p("M14 -6L18 -11V1L14 6Z"),
      line("M2 -13L-1 -7V7", "c", 1.4),
      line("M5 -6V-2M8 -6V-2M11 -6V-2", "c", 1.2),
    ],
  },
  {
    id: "yogurt",
    label: "Yogurt",
    words: ["yoghurt", "yogurt", "skyr", "labneh", "quark", "sour cream"],
    shapes: [
      p("M-11 -8H11L9 13Q9 16 6 16H-6Q-9 16 -9 13Z"),
      rect(-12.5, -12, 25, 3.5, 1.5),
      p("M9 -12Q13 -19 18 -17Q15 -13 12 -10.5Z"),
      rect(-7, -2, 14, 9, 2, "c"),
      line("M-4 2.5Q-2 0.5 0 2.5Q2 4.5 4 2.5", "s", 1.4),
    ],
  },
  {
    id: "sprig",
    label: "Rosemary and thyme",
    words: ["rosemary", "thyme", "dill", "lavender"],
    shapes: [
      line("M0 18V-15", "s", 1.8),
      ellipse(0, -16, 1.8, 3),
      line("M0 -9L-6 -14M0 -9L6 -14M0 -3L-7 -8M0 -3L7 -8M0 3L-8 -2M0 3L8 -2M0 9L-7 4M0 9L7 4", "s", 2.4),
    ],
  },
  {
    id: "cabbage",
    label: "Cabbage and lettuce",
    words: ["cabbage", "lettuce", "brussels sprout", "bok choy", "pak choi", "radicchio", "romaine", "iceberg", "savoy"],
    shapes: [
      circle(0, 1, 15),
      line("M0 15Q-2 5 0 -9M0 7Q-6 3 -10 -4M0 7Q6 3 10 -4M-1 1Q-5 -5 -4 -10M1 1Q5 -5 4 -10", "c", 1.6),
      line("M-14 -3Q-9 -14 1 -13.5", "c", 1.4),
    ],
  },
  {
    id: "leaf",
    label: "Herbs and leaves",
    words: [
      "spinach", "basil", "herb", "parsley", "cilantro", "coriander", "kale", "mint", "salad", "oregano", "sage", "leaves", "greens",
      "rocket", "arugula", "chard", "bay", "chive", "tarragon", "watercress", "marjoram", "sorrel",
    ],
    shapes: [p("M-18 0Q0 -14 18 0Q0 14 -18 0Z"), line("M-12 0H13M-3 0L2 -5M5 0L9 -4M-3 0L2 5", "c", 1.8)],
  },
  {
    id: "broccoli",
    label: "Broccoli",
    words: ["broccoli", "broccolini", "tenderstem", "rapini"],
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
    id: "cauliflower",
    label: "Cauliflower",
    words: ["cauliflower", "romanesco"],
    shapes: [
      circle(-8, -2, 6.5),
      circle(8, -2, 6.5),
      circle(-4, -9, 6),
      circle(4, -9, 6),
      circle(0, -3, 7),
      circle(-6, -6, 1, "c"),
      circle(1, -10, 1, "c"),
      circle(7, -5, 1, "c"),
      circle(-1, -3, 1, "c"),
      circle(-9, 0, 1, "c"),
      circle(9, 1, 1, "c"),
      line("M-17 -1Q-14 12 0 15Q14 12 17 -1", "c", 2.2),
      p("M-17 1Q-15 13 0 16Q-6 9 -7 3Z"),
      p("M17 1Q15 13 0 16Q6 9 7 3Z"),
      p("M-4 4H4L1.5 15H-1.5Z"),
    ],
  },
  {
    id: "eggplant",
    label: "Aubergine",
    words: ["aubergine", "eggplant", "brinjal"],
    shapes: [
      p("M-10 -5Q-6 -12 1 -8L13 2Q19 9 14 15Q9 19 3 13L-8 4Q-13 -1 -10 -5Z"),
      line("M-12 -1Q-11 -9 -3 -10", "c", 1.6),
      p("M-15 -1L-12 -6L-15 -11L-9 -10L-5 -15L-4 -9L1 -7L-6 -5Z"),
      line("M-9 -10L-14 -16", "s", 2.6),
      line("M-1 0L9 9", "c", 1.6),
    ],
  },
  {
    id: "zucchini",
    label: "Courgette and cucumber",
    words: ["courgette", "zucchini", "cucumber", "gherkin", "pickle", "marrow", "cornichon"],
    shapes: [
      p("M-15 -3Q-16 -7 -11 -7L12 -6Q17 -5 17 0Q17 5 12 6L-11 7Q-16 7 -15 3Z"),
      rect(-20, -2.2, 6, 4.4, 1.5),
      line("M-9 -3H-1M3 -3H11M-6 2.5H6", "c", 1.4),
    ],
  },
  {
    id: "celery",
    label: "Celery and rhubarb",
    words: ["celery", "rhubarb"],
    shapes: [
      p("M-7 17L-11.5 -6L-7.5 -7L-3 17Z"),
      p("M-2 17V-9H2V17Z"),
      p("M3 17L7.5 -7L11.5 -6L7 17Z"),
      circle(-10, -10, 4.5),
      circle(0, -13, 5),
      circle(10, -10, 4.5),
      line("M-8 -9L-6 -6M0 -11V-7M8 -9L6 -6", "c", 1.2),
    ],
  },
  {
    id: "asparagus",
    label: "Asparagus",
    words: ["asparagus"],
    shapes: [
      line("M-6 17L-9 -9", "s", 3.6),
      line("M0 17V-12", "s", 3.6),
      line("M6 17L9 -9", "s", 3.6),
      p("M-9.5 -16Q-7 -13 -7.5 -8H-11Q-12 -12 -9.5 -16Z"),
      p("M0 -19Q2.5 -15 1.8 -11H-1.8Q-2.5 -15 0 -19Z"),
      p("M9.5 -16Q12 -12 11 -8H7.5Q7 -13 9.5 -16Z"),
      line("M-9 4H9", "c", 2),
      line("M-8 -2L-6.5 -3.5M1 -4L2 -5.5M7.5 -2L9 -3.5", "c", 1),
    ],
  },
  {
    id: "beet",
    label: "Beetroot and radish",
    words: ["beet", "beetroot", "radish"],
    shapes: [
      p("M0 -4Q12 -4 12 5Q11 12 3 15L0 20L-3 15Q-11 12 -12 5Q-12 -4 0 -4Z"),
      line("M-1 -4L-6 -13M1 -4L6 -15", "s", 1.8),
      p("M-6 -12Q-15 -15 -15 -6Q-8 -6 -6 -12Z"),
      p("M6 -14Q14 -20 17 -12Q10 -9 6 -14Z"),
      line("M-6 1Q-7 7 -3 10", "c", 1.6),
    ],
  },
  {
    id: "artichoke",
    label: "Artichoke",
    words: ["artichoke"],
    shapes: [
      p("M0 -15Q12 -8 12 2Q10 12 0 13Q-10 12 -12 2Q-12 -8 0 -15Z"),
      rect(-2, 12, 4, 6, 1),
      line("M-11 1Q-5 -3 0 1Q5 -3 11 1M-9 7Q-4 3 0 7Q4 3 9 7M-6 -6Q0 -10 6 -6", "c", 1.6),
    ],
  },
  {
    id: "ginger",
    label: "Ginger",
    words: ["ginger", "galangal", "fresh turmeric"],
    shapes: [
      p("M-16 4Q-18 -2 -12 -3Q-11 -9 -6 -8Q-4 -4 -2 -4Q-1 -12 4 -12Q8 -11 7 -4Q12 -6 15 -2Q18 3 14 7Q4 10 -6 9Q-14 10 -16 4Z"),
      line("M-8 -2Q-6 2 -8 6M3 -4Q5 0 3 6M10 -1Q12 2 10 5", "c", 1.4),
    ],
  },
  {
    id: "avocado",
    label: "Avocado",
    words: ["avocado", "guacamole"],
    shapes: [
      p("M0 -16Q7 -16 8 -6Q14 2 13 8Q11 16 0 16Q-11 16 -13 8Q-14 2 -8 -6Q-7 -16 0 -16Z"),
      circle(0, 6, 7.5, "c"),
      circle(0, 6, 5.5),
      circle(-2, 4, 1.4, "c"),
    ],
  },
  {
    id: "olive",
    label: "Olives",
    words: ["olive", "caper", "kalamata"],
    shapes: [
      line("M-6 -3Q-4 -10 0 -12M7 -1Q6 -9 0 -12", "s", 1.6),
      p("M0 -12Q-8 -20 -17 -14Q-8 -10 0 -12Z"),
      p("M0 -12Q8 -20 17 -16Q8 -10 0 -12Z"),
      ellipse(-6, 6, 6, 8.5),
      ellipse(7, 8, 6, 8.5),
      circle(-8, 3, 1.4, "c"),
      circle(5, 5, 1.4, "c"),
    ],
  },
  {
    id: "apple",
    label: "Apple",
    words: ["apple"],
    shapes: [
      p("M0 -8Q6 -13 12 -8Q17 -2 14 7Q11 15 4 14Q0 12 -4 14Q-11 15 -14 7Q-17 -2 -12 -8Q-6 -13 0 -8Z"),
      line("M0 -8Q0 -13 -2 -17", "s", 2.2),
      p("M1 -12Q6 -19 13 -16Q8 -10 1 -12Z"),
      line("M-9 -3Q-10 2 -8 6", "c", 1.8),
    ],
  },
  {
    id: "pear",
    label: "Pear",
    words: ["pear", "quince"],
    shapes: [
      p("M0 -12Q5 -12 5 -5Q6 0 11 5Q14 12 8 15Q4 17 0 16Q-4 17 -8 15Q-14 12 -11 5Q-6 0 -5 -5Q-5 -12 0 -12Z"),
      line("M0 -12Q1 -16 3 -19", "s", 2),
      p("M1 -15Q-5 -21 -10 -17Q-4 -13 1 -15Z"),
      line("M-6 6Q-7 10 -5 13", "c", 1.6),
    ],
  },
  {
    id: "banana",
    label: "Banana",
    words: ["banana", "plantain"],
    shapes: [
      p("M-16 -8Q-16 9 0 11Q12 12 17 1Q11 5 2 4Q-8 2 -11 -9Z"),
      p("M-11.5 -8L-13 -15L-10 -16L-8.5 -9Z"),
      line("M-12 -2Q-6 6 5 7", "c", 1.4),
    ],
  },
  {
    id: "strawberry",
    label: "Strawberry",
    words: ["strawberry"],
    shapes: [
      p("M0 -8Q8 -12 13 -6Q16 2 8 10Q3 15 0 17Q-3 15 -8 10Q-16 2 -13 -6Q-8 -12 0 -8Z"),
      p("M-10 -8L-5 -14L0 -10L5 -14L10 -8L4 -7L0 -9L-4 -7Z"),
      line("M0 -10V-17", "s", 1.8),
      circle(-6, -2, 1, "c"),
      circle(0, -3, 1, "c"),
      circle(6, -2, 1, "c"),
      circle(-8, 3, 1, "c"),
      circle(-3, 3, 1, "c"),
      circle(3, 3, 1, "c"),
      circle(8, 3, 1, "c"),
      circle(-4, 8, 1, "c"),
      circle(1, 9, 1, "c"),
      circle(5, 7.5, 1, "c"),
      circle(0, 13, 1, "c"),
    ],
  },
  {
    id: "berries",
    label: "Berries",
    words: ["berry", "raspberry", "blackberry", "blueberry", "cranberry", "gooseberry", "boysenberry", "goji", "acai"],
    shapes: [
      circle(-7, 5, 7.5),
      circle(7, 5, 7.5),
      circle(0, -7, 7.5),
      line("M-9 3L-5 7M-5 3L-9 7M5 3L9 7M9 3L5 7M-2 -9L2 -5M2 -9L-2 -5", "c", 1.4),
      p("M3 -13Q8 -20 15 -17Q10 -12 3 -13Z"),
    ],
  },
  {
    id: "grape",
    label: "Grapes",
    words: ["grape", "raisin", "sultana", "currant"],
    shapes: [
      circle(-9, -4, 3.4),
      circle(-3, -4, 3.4),
      circle(3, -4, 3.4),
      circle(9, -4, 3.4),
      circle(-6, 2, 3.4),
      circle(0, 2, 3.4),
      circle(6, 2, 3.4),
      circle(-3, 8, 3.4),
      circle(3, 8, 3.4),
      circle(0, 14, 3.4),
      line("M0 -7V-15M0 -15Q-5 -17 -6 -13", "s", 1.8),
      p("M1 -12Q8 -19 15 -14Q9 -8 1 -12Z"),
    ],
  },
  {
    id: "pineapple",
    label: "Pineapple",
    words: ["pineapple"],
    shapes: [
      ellipse(0, 6, 9, 12),
      line("M-8 0L4 14M-5 -4L8 9M-9 7L-2 16M2 -5L9 3M8 0L-4 14M5 -4L-8 9M9 7L2 16M-2 -5L-9 3", "c", 1.2),
      p("M0 -5L-9 -14L-3 -11L0 -20L3 -11L9 -14Z"),
    ],
  },
  {
    id: "melon",
    label: "Melon",
    words: ["melon", "watermelon", "cantaloupe", "honeydew"],
    shapes: [
      p("M-18 -5A18 18 0 0 0 18 -5Z"),
      line("M-14.5 -5A14.5 14.5 0 0 0 14.5 -5", "c", 1.6),
      ellipse(-7, 1, 1.2, 2, "c"),
      ellipse(0, 3, 1.2, 2, "c"),
      ellipse(7, 1, 1.2, 2, "c"),
      ellipse(-3.5, 7, 1.2, 2, "c"),
      ellipse(3.5, 7, 1.2, 2, "c"),
    ],
  },
  {
    id: "peach",
    label: "Peach and plum",
    words: ["peach", "apricot", "nectarine", "plum", "damson"],
    shapes: [
      circle(0, 3, 13),
      line("M0 -9Q-6 2 0 15", "c", 1.6),
      line("M0 -10V-14", "s", 2),
      p("M1 -11Q6 -19 14 -16Q9 -10 1 -11Z"),
    ],
  },
  {
    id: "mango",
    label: "Mango",
    words: ["mango", "papaya"],
    shapes: [
      p("M-12 8Q-17 -4 -8 -11Q2 -17 11 -10Q17 -3 13 6Q8 15 -2 14Q-9 14 -12 8Z"),
      line("M7 -12L10 -16", "s", 2),
      p("M9 -14Q12 -20 19 -19Q16 -13 9 -14Z"),
      line("M-8 0Q-7 -6 -2 -8", "c", 1.6),
    ],
  },
  {
    id: "pomegranate",
    label: "Pomegranate",
    words: ["pomegranate"],
    shapes: [
      circle(0, 3, 13),
      p("M-5 -8L-6.5 -15L-3 -12L0 -16L3 -12L6.5 -15L5 -8Z"),
      line("M-9 0Q-9 6 -5 10", "c", 1.6),
    ],
  },
  {
    id: "kiwi",
    label: "Kiwi",
    words: ["kiwi", "kiwifruit"],
    shapes: [
      ellipse(0, 0, 15, 11.5),
      ellipse(0, 0, 12, 8.5, "c"),
      ellipse(0, 0, 4.5, 3),
      ...ring(10, 7.2, 5.4, 1, "s"),
    ],
  },
  {
    id: "fig",
    label: "Fig",
    words: ["fig"],
    shapes: [
      p("M0 -14Q3 -11 4 -7Q14 -2 13 6Q11 15 0 15Q-11 15 -13 6Q-14 -2 -4 -7Q-3 -11 0 -14Z"),
      line("M0 -14L1 -18", "s", 2.4),
      p("M0 -5Q9 -1 9 6Q8 12 0 12Q-8 12 -9 6Q-9 -1 0 -5Z", "c"),
      p("M0 -1Q5 2 5 6Q4 9 0 9Q-4 9 -5 6Q-5 2 0 -1Z"),
      circle(-6, 7, 0.9),
      circle(6, 7, 0.9),
      circle(-5, 2, 0.9),
      circle(5, 2, 0.9),
    ],
  },
  {
    id: "poultry",
    label: "Chicken and poultry",
    words: ["chicken", "turkey", "duck", "goose", "quail", "poussin", "drumstick", "thigh", "wing", "pheasant"],
    shapes: [
      p("M-16 6Q-17 -6 -5 -7Q7 -8 13 0Q16 8 9 11Q0 14 -8 13Q-15 11 -16 6Z"),
      line("M1 -4L5 -13M8 -2L14 -10", "s", 4),
      circle(4, -15, 2.2),
      circle(7, -14, 2.2),
      circle(14, -12.5, 2.2),
      circle(16.5, -10, 2.2),
      line("M-10 0Q-5 -4 1 -3", "c", 1.8),
      line("M-19 15H19", "s", 2.2),
    ],
  },
  {
    id: "sausage",
    label: "Sausages",
    words: ["sausage", "chorizo", "salami", "frankfurter", "hot dog", "bratwurst", "kielbasa", "pepperoni", "merguez", "nduja"],
    shapes: [
      rect(-20, 0, 14, 10, 5),
      rect(-7, -9, 14, 10, 5),
      rect(6, 0, 14, 10, 5),
      line("M-7.5 2L-5 -1M5 -1L7.5 2", "s", 2.4),
      line("M-16 3.5H-10M-3 -5.5H3M10 3.5H16", "c", 1.4),
    ],
  },
  {
    id: "bacon",
    label: "Bacon and ham",
    words: ["bacon", "pancetta", "prosciutto", "ham", "lardon*", "guanciale", "serrano", "speck"],
    shapes: [...bacon(-5), ...bacon(8)],
  },
  {
    id: "steak",
    label: "Beef, pork and lamb",
    words: ["beef", "steak", "veal", "venison", "lamb", "pork", "brisket", "sirloin", "ribeye", "short rib", "chop", "mutton", "oxtail"],
    shapes: [
      p("M-14 -7Q-11 -13 -1 -12Q11 -12 15 -6Q19 2 13 8Q5 14 -6 12Q-16 10 -17 2Q-17 -3 -14 -7Z"),
      line("M-13 -5Q-10 -10 -1 -10Q10 -10 13 -5", "c", 1.5),
      line("M3 -8V9M-5 0H3", "c", 2.4),
      circle(7, 3, 1.4, "c"),
    ],
  },
  {
    id: "tofu",
    label: "Tofu",
    words: ["tofu", "tempeh", "seitan"],
    shapes: [...cube(0, -1, 14), line("M-7 -4.5L7 -11.5M-7 -11.5L7 -4.5", "c", 1.3)],
  },
  {
    id: "sugar",
    label: "Sugar",
    words: ["sugar", "sweetener", "demerara", "muscovado", "icing sugar"],
    shapes: [...cube(-7, 7, 7), ...cube(7, 7, 7), ...cube(0, -5, 7)],
  },
  {
    id: "honey",
    label: "Honey and syrup",
    words: ["honey", "syrup", "maple syrup", "molasses", "treacle", "agave"],
    shapes: [
      p("M-12 -5Q-15 5 -10 12Q-8 15 0 15Q8 15 10 12Q15 5 12 -5Z"),
      rect(-13, -9.5, 26, 5, 2),
      p("M-6 -4.5Q-6 2 -4 2Q-2 2 -2 -4.5Z", "c"),
      p("M2 2L6 4.5V9.5L2 12L-2 9.5V4.5Z", "c"),
      line("M3 -10L12 -18", "s", 2),
      circle(14, -17, 3.6),
      line("M11.5 -18.5L16.5 -15.5", "c", 1),
    ],
  },
  {
    id: "cinnamon",
    label: "Cinnamon",
    words: ["cinnamon", "cassia"],
    shapes: [
      rect(-16, -10, 29, 6, 3),
      rect(-13, -2, 29, 6, 3),
      rect(-16, 6, 29, 6, 3),
      line("M10 -7Q12 -8 12 -6M13 1Q15 0 15 2M10 9Q12 8 12 10", "c", 1.1),
      line("M-2 -11V13", "c", 1.8),
    ],
  },
  {
    id: "vanilla",
    label: "Vanilla",
    words: ["vanilla"],
    shapes: [
      line("M-12 17Q-2 4 15 -10", "s", 3),
      line("M-6 18Q4 8 18 -4", "s", 3),
      circle(-10, -12, 3.2),
      circle(-5, -8, 3.2),
      circle(-10, -5, 3.2),
      circle(-15, -8, 3.2),
      circle(-6, -14, 3.2),
      circle(-9, -9, 2, "c"),
      circle(-9, -9, 1),
    ],
  },
  {
    id: "staranise",
    label: "Star anise",
    words: ["star anise", "anise"],
    shapes: [p(starPath(8, 16, 6)), circle(0, 0, 2.6, "c"), ...ring(8, 9, 9, 1.5, "c")],
  },
  {
    id: "coffee",
    label: "Coffee",
    words: ["coffee", "espresso"],
    shapes: [
      ellipse(-6, -3, 7, 9.5),
      ellipse(7, 4, 7, 9.5),
      line("M-6 -12Q-9 -7 -6 -3Q-3 1 -6 6M7 -5Q4 0 7 4Q10 8 7 13", "c", 1.6),
    ],
  },
  {
    id: "rice",
    label: "Rice",
    words: ["rice", "risotto", "arborio", "basmati", "jasmine rice"],
    shapes: [
      p("M-14 -1Q-14 -10 -6 -11Q0 -16 6 -11Q14 -10 14 -1Z"),
      p("M-17 -1H17Q16 13 0 15Q-16 13 -17 -1Z"),
      line("M-17 -1H17", "c", 1.6),
      ellipse(-6, -6, 1, 1.8, "c"),
      ellipse(0, -10, 1, 1.8, "c"),
      ellipse(5, -5, 1, 1.8, "c"),
      ellipse(-1, -4.5, 1, 1.8, "c"),
      ellipse(9, -8, 1, 1.8, "c"),
      ellipse(-10, -4, 1, 1.8, "c"),
    ],
  },
  {
    id: "water",
    label: "Water",
    words: ["water", "ice", "sparkling water"],
    shapes: [
      p("M0 -17Q4 -9 10 -1Q14 6 10 12Q6 16 0 16Q-6 16 -10 12Q-14 6 -10 -1Q-4 -9 0 -17Z"),
      line("M-6 4Q-6 9 -2 11", "c", 1.8),
    ],
  },

  // --- Broad catch-alls, after every specific motif --------------------------
  {
    id: "grain",
    label: "Grains",
    fallback: true,
    words: ["oat", "oatmeal", "quinoa", "couscous", "barley", "bulgur", "polenta", "wheat", "grain", "cornmeal", "semolina", "millet", "farro", "spelt", "buckwheat", "rye", "freekeh"],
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
      "cumin", "nutmeg", "turmeric", "spice", "cardamom", "clove", "mustard", "sauce", "soy", "miso", "tahini", "allspice",
      "saffron", "baking powder", "baking soda", "jam", "garam masala", "five spice", "za'atar",
      "sumac", "ketchup", "mayonnaise", "worcestershire", "extract", "gelatin*", "bicarbonate",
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
    words: ["vegetable", "veg", "veggie", "turnip", "celeriac", "fennel", "okra", "swede", "rutabaga", "kohlrabi", "jicama", "root"],
    shapes: [
      p("M0 -5Q14 -5 14 5Q13 11 3 13L0 19L-3 13Q-13 11 -14 5Q-14 -5 0 -5Z"),
      line("M-13 1Q0 4 13 1", "c", 1.6),
      p("M-2 -5Q-13 -9 -11 -17Q-3 -14 -2 -5Z"),
      p("M0 -5Q-2 -14 1 -20Q5 -13 0 -5Z"),
      p("M2 -5Q12 -9 12 -16Q4 -14 2 -5Z"),
    ],
  },
  {
    id: "fruit",
    label: "Fruit",
    fallback: true,
    words: ["fruit", "cherry", "date", "lychee", "passion fruit", "persimmon", "guava", "starfruit", "prune"],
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
    words: ["mince", "meatball", "meat", "liver", "goat", "rabbit", "burger", "patty"],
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
    words: ["milk", "cream", "buttermilk", "kefir", "creme fraiche", "crème fraîche", "custard", "dairy", "evaporated milk", "condensed milk"],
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
