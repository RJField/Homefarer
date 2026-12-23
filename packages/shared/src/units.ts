/**
 * Unit handling for recipe amounts and shopping lists. Plain code, never AI:
 * merging "200 g butter" and "0.5 kg butter" must always give 700 g.
 */

/** Containers and parts things are counted in: a word for one, and for several. German recipes keep their own words. */
export const COUNTED = {
  clove: ["clove", "cloves"], can: ["can", "cans"], jar: ["jar", "jars"], packet: ["packet", "packets"],
  bunch: ["bunch", "bunches"], head: ["head", "heads"], stalk: ["stalk", "stalks"], sprig: ["sprig", "sprigs"],
  slice: ["slice", "slices"], stick: ["stick", "sticks"], sheet: ["sheet", "sheets"], strip: ["strip", "strips"],
  leaf: ["leaf", "leaves"], handful: ["handful", "handfuls"], pinch: ["pinch", "pinches"], dash: ["dash", "dashes"],
  zehe: ["Zehe", "Zehen"], dose: ["Dose", "Dosen"], bund: ["Bund", "Bund"], becher: ["Becher", "Becher"],
  packung: ["Packung", "Packungen"], "päckchen": ["Päckchen", "Päckchen"], scheibe: ["Scheibe", "Scheiben"],
  prise: ["Prise", "Prisen"], msp: ["Msp.", "Msp."],
} as const satisfies Record<string, readonly [string, string]>;
export type CountedUnit = keyof typeof COUNTED;

/** Each counted unit only adds up with itself: 2 cloves and 1 head of garlic aren't 3 of anything. */
export type Dimension = "mass" | "volume" | "count" | CountedUnit;

interface UnitDef {
  dimension: Dimension;
  /** Factor to the base unit of the dimension: grams, millilitres or pieces (1 for anything counted). */
  toBase: number;
}

const counted = Object.fromEntries(Object.keys(COUNTED).map((u) => [u, { dimension: u, toBase: 1 }])) as {
  [U in CountedUnit]: { dimension: U; toBase: 1 };
};

export const UNITS = {
  g: { dimension: "mass", toBase: 1 },
  kg: { dimension: "mass", toBase: 1000 },
  oz: { dimension: "mass", toBase: 28.349523125 },
  lb: { dimension: "mass", toBase: 453.59237 },
  ml: { dimension: "volume", toBase: 1 },
  l: { dimension: "volume", toBase: 1000 },
  tsp: { dimension: "volume", toBase: 4.92892159375 },
  tbsp: { dimension: "volume", toBase: 14.78676478125 },
  cup: { dimension: "volume", toBase: 236.5882365 },
  floz: { dimension: "volume", toBase: 29.5735295625 },
  piece: { dimension: "count", toBase: 1 },
  ...counted,
} as const satisfies Record<string, UnitDef>;

export type Unit = keyof typeof UNITS;

const ALIASES: Record<string, Unit> = {
  gram: "g", grams: "g", gr: "g",
  kilogram: "kg", kilograms: "kg", kilo: "kg", kilos: "kg",
  ounce: "oz", ounces: "oz",
  pound: "lb", pounds: "lb", lbs: "lb",
  milliliter: "ml", milliliters: "ml", millilitre: "ml", millilitres: "ml",
  liter: "l", liters: "l", litre: "l", litres: "l",
  teaspoon: "tsp", teaspoons: "tsp",
  tablespoon: "tbsp", tablespoons: "tbsp",
  cups: "cup",
  "fl oz": "floz",
  pc: "piece", pcs: "piece", pieces: "piece", x: "piece",
  // German recipes: Teelöffel, Esslöffel, Gramm, Stück.
  tl: "tsp", el: "tbsp", gramm: "g", stk: "piece", "stück": "piece",
  tin: "can", tins: "can", pck: "päckchen",
  ...Object.fromEntries(Object.entries(COUNTED).map(([unit, [, many]]) => [many.toLowerCase().replace(/\.$/, ""), unit as CountedUnit])),
};

export const isCounted = (unit: string | null): unit is CountedUnit => unit !== null && Object.hasOwn(COUNTED, unit);

/** Bought whole: nobody buys 1.5 onions or half a can. */
export const isWhole = (unit: string): boolean => unit === "piece" || isCounted(unit);

/** The unit as written after an amount: "3 cloves", "1 can", "2 fl oz". Empty for plain counted things. */
export function unitLabel(unit: string | null, quantity: number): string {
  if (!unit || unit === "piece") return "";
  if (isCounted(unit)) return COUNTED[unit][quantity > 1 ? 1 : 0];
  return unit === "floz" ? "fl oz" : unit;
}

/** Normalises a written unit ("Tablespoons", "kg", "fl oz") to a known unit, or null. */
export function parseUnit(raw: string): Unit | null {
  const key = raw.trim().toLowerCase().replace(/\.$/, "");
  if (Object.hasOwn(UNITS, key)) return key as Unit;
  return Object.hasOwn(ALIASES, key) ? ALIASES[key]! : null;
}

export interface Amount {
  quantity: number;
  unit: Unit;
}

/** Converts an amount to another unit of the same dimension, or returns null. */
export function convert(amount: Amount, to: Unit): Amount | null {
  const from = UNITS[amount.unit];
  const target = UNITS[to];
  if (from.dimension !== target.dimension) return null;
  return { quantity: (amount.quantity * from.toBase) / target.toBase, unit: to };
}

export type UnitSystem = "metric" | "us";

/** Picks a readable unit for a base quantity, such as 1600 g -> 1.6 kg. */
function display(baseQuantity: number, dimension: Dimension, system: UnitSystem): Amount {
  if (dimension === "count") return { quantity: baseQuantity, unit: "piece" };
  if (dimension !== "mass" && dimension !== "volume") return { quantity: baseQuantity, unit: dimension };
  if (system === "metric") {
    const unit: Unit = dimension === "mass"
      ? baseQuantity >= 1000 ? "kg" : "g"
      : baseQuantity >= 1000 ? "l" : "ml";
    return { quantity: baseQuantity / UNITS[unit].toBase, unit };
  }
  const unit: Unit = dimension === "mass"
    ? baseQuantity >= UNITS.lb.toBase ? "lb" : "oz"
    : baseQuantity >= UNITS.cup.toBase / 4 ? "cup" : baseQuantity >= UNITS.tbsp.toBase ? "tbsp" : "tsp";
  return { quantity: baseQuantity / UNITS[unit].toBase, unit };
}

/**
 * Adds amounts of the same ingredient. Amounts of different dimensions (say
 * 2 pieces and 300 g of onion) cannot be added, so one result per dimension
 * comes back.
 */
export function sumAmounts(amounts: readonly Amount[], system: UnitSystem = "metric"): Amount[] {
  const totals = new Map<Dimension, number>();
  for (const a of amounts) {
    const def = UNITS[a.unit];
    totals.set(def.dimension, (totals.get(def.dimension) ?? 0) + a.quantity * def.toBase);
  }
  return [...totals].map(([dimension, base]) => roundAmount(display(base, dimension, system)));
}

const METRIC = new Set<Unit>(["g", "kg", "ml", "l"]);

/**
 * Adds two amounts of the same ingredient the way a person would write the
 * total: 2 tbsp + 1 tbsp = 3 tbsp, 1 cup + 2 tbsp = 1.13 cup, and
 * 200 g + 0.5 kg = 700 g. Null when they can't be added (2 pieces and 300 g).
 */
export function addAmounts(a: Amount, b: Amount): Amount | null {
  if (a.unit === b.unit) return roundAmount({ quantity: a.quantity + b.quantity, unit: a.unit });
  const da = UNITS[a.unit], db = UNITS[b.unit];
  if (da.dimension !== db.dimension) return null;
  if (METRIC.has(a.unit) && METRIC.has(b.unit)) return sumAmounts([a, b])[0]!;
  // Mixed with a cup or spoon measure: keep the bigger of the two units.
  const unit = da.toBase >= db.toBase ? a.unit : b.unit;
  return roundAmount({ quantity: (a.quantity * da.toBase + b.quantity * db.toBase) / UNITS[unit].toBase, unit });
}

/** Scales a recipe amount from the recipe's servings to the planned servings. */
export function scaleAmount(amount: Amount, fromServings: number, toServings: number): Amount {
  if (fromServings <= 0) throw new RangeError("fromServings must be positive");
  return roundAmount({ quantity: (amount.quantity * toServings) / fromServings, unit: amount.unit });
}

function roundAmount(a: Amount): Amount {
  return { quantity: Math.round(a.quantity * 100) / 100, unit: a.unit };
}
