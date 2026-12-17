import type { RecipeIngredient } from "./schemas";

/**
 * Builds the mise en place for a recipe from its ingredient lines, without AI.
 * Ingredients that need work ("1 onion, finely chopped") get their own prep
 * step; everything else is measured out and set aside in one step per group.
 * The AI import goes further and also moves prep hidden in the cooking steps.
 */

const FRACTIONS: [number, string][] = [
  [0.125, "⅛"], [0.25, "¼"], [1 / 3, "⅓"], [0.375, "⅜"], [0.5, "½"], [0.625, "⅝"], [2 / 3, "⅔"], [0.75, "¾"], [0.875, "⅞"],
];

/** 1.5 -> "1½", 0.333 -> "⅓", 2 -> "2", 1.37 -> "1.37". */
export function formatQuantity(q: number): string {
  const whole = Math.floor(q);
  const rest = q - whole;
  if (rest < 0.01) return String(whole);
  const frac = FRACTIONS.find(([v]) => Math.abs(v - rest) < 0.004);
  if (frac) return `${whole === 0 ? "" : whole}${frac[1]}`;
  return String(Math.round(q * 100) / 100);
}

const UNIT_LABEL: Record<string, string> = { piece: "", floz: "fl oz" };

/** "1½ cup flour", "3 eggs", "salt". */
export function formatIngredient(i: { quantity: number | null; unit: string | null; name: string }): string {
  if (i.quantity === null) return i.name;
  const unit = i.unit ? (UNIT_LABEL[i.unit] ?? i.unit) : "";
  return [formatQuantity(i.quantity), unit, i.name].filter(Boolean).join(" ");
}

/** Notes that describe work to do on the ingredient, rather than a kind or a size. */
const PREP_WORDS =
  /\b(chop|chopped|dice|diced|mince|minced|slice|sliced|grate|grated|zest|zested|juice|juiced|peel|peeled|crush|crushed|cube|cubed|shred|shredded|halve|halved|quarter|quartered|trim|trimmed|rinse|rinsed|wash|washed|drain|drained|soak|soaked|beat|beaten|whisk|whisked|melt|melted|soften|softened|toast|toasted|sift|sifted|cut|julienne|deseed|deseeded|seeded|pitted|cored|thaw|thawed|room temperature|torn|crumbled|separated)\b/i;

export function needsPrep(i: Pick<RecipeIngredient, "note">): boolean {
  return Boolean(i.note && PREP_WORDS.test(i.note));
}

export function buildMiseEnPlace(ingredients: readonly RecipeIngredient[]): string[] {
  const steps: string[] = [];
  for (const i of ingredients) {
    if (needsPrep(i)) steps.push(`${capitalise(formatIngredient(i))}: ${i.note}.`);
  }

  // Everything else gets measured out, grouped the way the recipe groups it.
  const groups = new Map<string | null, string[]>();
  for (const i of ingredients) {
    if (needsPrep(i)) continue;
    const list = groups.get(i.group) ?? [];
    list.push(formatIngredient(i));
    groups.set(i.group, list);
  }
  for (const [group, items] of groups) {
    const prefix = group ? `${capitalise(group.replace(/:$/, ""))}: measure out` : "Measure out";
    steps.push(`${prefix} ${items.join(", ")}.`);
  }
  return steps;
}

function capitalise(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
