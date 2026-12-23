import { formatIngredient, parseIngredientLine, type RecipeIngredient } from '@homefarer/shared';

/**
 * Ingredients are edited as plain text, one per line, the way people write
 * them. A line ending in ":" starts a group ("For the sauce:").
 */
export function ingredientsToText(ingredients: readonly RecipeIngredient[]): string {
  const lines: string[] = [];
  let group: string | null = null;
  for (const i of ingredients) {
    if (i.group !== group) {
      group = i.group;
      if (group) lines.push(`${group.replace(/:$/, '')}:`);
    }
    lines.push(lineOf(i));
  }
  return lines.join('\n');
}

/** One ingredient as its line in the editor. */
const lineOf = (i: RecipeIngredient) => formatIngredient(i) + (i.note ? `, ${i.note}` : '');

/**
 * Reads the editor's text back. Lines that still read as they did in `before`
 * keep that ingredient as it was, so saving doesn't undo what the AI (or an
 * earlier edit) understood about them; only changed lines are read afresh.
 */
export function textToIngredients(text: string, before: readonly RecipeIngredient[] = []): RecipeIngredient[] {
  const known = new Map(before.map((i) => [lineOf(i).trim(), i]));
  const out: RecipeIngredient[] = [];
  let group: string | null = null;
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    if (line.endsWith(':') && !/\d/.test(line)) {
      group = line.slice(0, -1).trim() || null;
      continue;
    }
    const same = known.get(line);
    if (same) {
      out.push({ ...same, group });
      continue;
    }
    // Fractions as shown ("1½ cup") read back the same way.
    out.push({ ...parseIngredientLine(line), group });
  }
  return out;
}

/** Gives an ingredient another name on the first line that has it. The text comes back unchanged when none does. */
export function renameLine(text: string, was: string, now: string, before: readonly RecipeIngredient[] = []): string {
  const lines = text.split('\n');
  for (const [n, line] of lines.entries()) {
    const [i] = textToIngredients(line, before);
    if (i?.name !== was) continue;
    lines[n] = lineOf({ ...i, name: now });
    return lines.join('\n');
  }
  return text;
}

/** Swaps a name in the steps, keeping capitals. "Olive oil" inside "extra virgin olive oil" is left when that's the new name. */
export function renameInSteps(text: string, was: string, now: string): string {
  const either = [was, now].sort((a, b) => b.length - a.length).map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return text.replace(new RegExp(`(?<!\\p{L})(?:${either.join('|')})(?!\\p{L})`, 'giu'), (found) => {
    if (found.toLowerCase() !== was.toLowerCase()) return found;
    return /^\p{Lu}/u.test(found) ? now.charAt(0).toUpperCase() + now.slice(1) : now;
  });
}

/** The line someone is typing on: the first one that differs from the text before. */
export function changedLine(before: string, after: string): number {
  const old = before.split('\n');
  return after.split('\n').findIndex((l, n) => l !== old[n]);
}

export function linesToList(text: string): string[] {
  return text
    .split('\n')
    .map((l) => l.replace(/^\s*(\d+[.)]|[-•*]|\[ ?\])\s*/, '').trim())
    .filter(Boolean);
}
