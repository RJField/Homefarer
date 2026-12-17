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
    lines.push(formatIngredient(i) + (i.note ? `, ${i.note}` : ''));
  }
  return lines.join('\n');
}

export function textToIngredients(text: string): RecipeIngredient[] {
  const out: RecipeIngredient[] = [];
  let group: string | null = null;
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    if (line.endsWith(':') && !/\d/.test(line)) {
      group = line.slice(0, -1).trim() || null;
      continue;
    }
    // Fractions as shown ("1½ cup") read back the same way.
    out.push({ ...parseIngredientLine(line), group });
  }
  return out;
}

export function linesToList(text: string): string[] {
  return text
    .split('\n')
    .map((l) => l.replace(/^\s*(\d+[.)]|[-•*]|\[ ?\])\s*/, '').trim())
    .filter(Boolean);
}
