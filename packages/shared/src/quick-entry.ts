import { formatQuantity } from "./mise-en-place";
import { isCounted, parseUnit, unitLabel, type Unit } from "./units";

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

export function formatAmount(quantity: number | null, unit: string | null): string {
  if (quantity === null) return "";
  return [formatQuantity(quantity), unitLabel(unit, quantity)].filter(Boolean).join(" ");
}
