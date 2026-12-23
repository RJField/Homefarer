import { ingredientKey, parseIngredientLine } from "./ingredients";
import { formatQuantity } from "./mise-en-place";
import { isCounted, parseUnit, unitLabel, UNITS, type Amount, type Unit } from "./units";

/**
 * Reads quick entries like "2 l milk", "500g flour" or "eggs" into an amount
 * and a name, so people can type the way they think.
 */
export function parseQuickEntry(raw: string): { text: string; quantity: number | null; unit: Unit | null } {
  const input = raw.trim().replace(/\s+/g, " ");
  const match = /^(\d+(?:[.,]\d+)?)\s*(\p{L}+\.?(?: oz)?)?\s+(.+)$/u.exec(input);
  if (!match) return { text: input, quantity: null, unit: null };

  const quantity = Number(match[1]!.replace(",", "."));
  const read = match[2] ? parseUnit(match[2]) : null;
  // "2 can openers" are openers: a counting word has to agree with the number.
  const unit = isCounted(read) && match[2]!.toLowerCase() === read && unitLabel(read, quantity).toLowerCase() !== read ? null : read;
  // "2 large eggs": "large" is not a unit, so it stays part of the name.
  const text = match[2] && !unit ? `${match[2]} ${match[3]}` : match[3]!;
  return { text, quantity, unit: unit ?? "piece" };
}

/** An amount typed on its own: "500 g", "1½ kg", "2 cans", "3". Null when it isn't one. */
export function parseAmount(raw: string): Amount | null {
  const { quantity, unit, name, note } = parseIngredientLine(`${raw.trim()} item`);
  return quantity !== null && quantity > 0 && unit && name === "item" && note === null ? { quantity, unit } : null;
}

/** An amount in a unit that can be added up; a number without a unit counts things. Null for "some salt". */
export function amountIn(quantity: number | null, unit: string | null): Amount | null {
  if (quantity === null) return null;
  if (!unit) return { quantity, unit: "piece" };
  return unit in UNITS ? { quantity, unit: unit as Unit } : null;
}

interface Entry { text: string; quantity: number | null; unit: string | null }

/**
 * The line something typed joins: one still to buy, for the same thing, in an
 * amount it adds up with. "2 onions" joins "3 onions" but not "200 g onions".
 */
export function lineToJoin<T extends Entry & { checked: boolean }>(entry: Entry, lines: readonly T[]): T | undefined {
  const same = lines.filter((l) => !l.checked && ingredientKey(l.text) === ingredientKey(entry.text));
  const amount = amountIn(entry.quantity, entry.unit);
  if (!amount) return same[0];
  const adds = (l: T) => {
    const there = amountIn(l.quantity, l.unit);
    return there !== null && UNITS[there.unit].dimension === UNITS[amount.unit].dimension;
  };
  return same.find(adds) ?? same.find((l) => l.quantity === null);
}

export function formatAmount(quantity: number | null, unit: string | null): string {
  if (quantity === null) return "";
  return [formatQuantity(quantity), unitLabel(unit, quantity)].filter(Boolean).join(" ");
}
