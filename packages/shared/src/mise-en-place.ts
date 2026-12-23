import type { RecipeIngredient } from "./schemas";
import { isCounted, unitLabel } from "./units";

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

/** "1½ cup flour", "3 eggs", "2 cloves garlic", "salt". */
export function formatIngredient(i: { quantity: number | null; unit: string | null; name: string }): string {
  if (i.quantity === null) return i.name;
  return [formatQuantity(i.quantity), unitLabel(i.unit, i.quantity), i.name].filter(Boolean).join(" ");
}

/** "2 cans chickpeas (400 g each)" and what else the note says, so a can's size isn't read as something to do. */
function withSize(i: RecipeIngredient): { line: string; note: string | null } {
  const size = isCounted(i.unit) ? /^(\d+(?:[.,]\d+)? (?:g|kg|ml|l|oz|lb)(?: each)?)(?:, |$)/.exec(i.note ?? "") : null;
  const line = formatIngredient(i);
  return size ? { line: `${line} (${size[1]})`, note: i.note!.slice(size[0].length) || null } : { line, note: i.note };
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
    const { line, note } = withSize(i);
    if (needsPrep(i)) steps.push(`${capitalise(line)}: ${note}.`);
  }

  // Everything else gets measured out, grouped the way the recipe groups it.
  const groups = new Map<string | null, string[]>();
  for (const i of ingredients) {
    if (needsPrep(i)) continue;
    const list = groups.get(i.group) ?? [];
    list.push(withSize(i).line);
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

// ---------------------------------------------------------------------------
// The oven

/** A sentence that tells you to turn the oven (or the grill) on: "Preheat the oven to 200°C.", "Heat the grill to high." */
const PREHEAT = /\b(?:pre-?heat|heat|turn on|switch on)\b[^.;!?]*\b(?:oven|grill|broiler)\b|\b(?:oven|grill|broiler)\b[^.;!?]*\b(?:pre-?heat|heat up|turn(?:ed)? on|switch(?:ed)? on)\b(?!ed)/i;
/** "Bake in a preheated oven" says the oven is already hot: not a step of its own. */
const PREHEATED = /\bpre-?heated\b/i;
/** An oven temperature: "200°C", "400 °F", "180C fan", "180 degrees", "gas mark 6". */
const TEMPERATURE = /\b(\d{2,3})\s*(?:°\s*|degrees?\s*)(c|f|celsius|fahrenheit)?\b(?:\s*\(?\s*(\d{2,3})\s*°?\s*(c|f)\s*fan\)?|\s*fan)?|\bgas\s*mark\s*\d+/i;
const MENTIONS_OVEN = /\b(oven|bake|baking|roast|roasting)\b/i;

function sentences(step: string): string[] {
  return step.match(/[^.!?]+(?:[.!?]+|$)/g)?.map((s) => s.trim()).filter(Boolean) ?? [step];
}

function tidy(sentence: string): string {
  // "Meanwhile, preheat the oven to 200°C" is its own step now.
  const s = sentence.replace(/^(?:meanwhile|first|to start|before you start|while \w+ \w+)[,:]?\s+/i, "").replace(/[;,]\s*$/, "");
  const capital = s.charAt(0).toUpperCase() + s.slice(1);
  return /[.!?]$/.test(capital) ? capital : `${capital}.`;
}

/**
 * Turning the oven on is part of the mise en place: it takes as long as the
 * chopping, so it should start then, not when the dish is ready to go in.
 * It is the first prep step, since it takes the longest: a "preheat the oven"
 * step already in the prep moves to the top, one in the cooking steps moves
 * into the prep, and a recipe that bakes at a temperature but never says to
 * turn the oven on gets "Heat the oven to 200°C." first. Prep that mentions
 * the oven some other way is left alone.
 */
export function ovenInPrep<T extends { prepSteps: readonly string[]; steps: readonly string[] }>(recipe: T): T {
  const heats = (s: string) => PREHEAT.test(s) && !PREHEATED.test(s);
  const inPrep = recipe.prepSteps.filter(heats);
  if (inPrep.length) {
    if (recipe.prepSteps.slice(0, inPrep.length).every(heats)) return recipe;
    return { ...recipe, prepSteps: [...inPrep, ...recipe.prepSteps.filter((s) => !heats(s))] };
  }
  if (recipe.prepSteps.some((s) => /\b(oven|grill|broiler)\b/i.test(s))) return recipe;
  const moved: string[] = [];
  const steps = recipe.steps.flatMap((step) => {
    const parts = sentences(step);
    const kept = parts.filter((s) => {
      if (PREHEATED.test(s) || !PREHEAT.test(s)) return true;
      moved.push(tidy(s));
      return false;
    });
    if (kept.length === parts.length) return [step];
    return kept.length ? [kept.join(" ")] : [];
  });
  if (moved.length) return { ...recipe, prepSteps: [...moved, ...recipe.prepSteps], steps };

  // No step says to turn it on, but something goes in at a temperature.
  for (const step of recipe.steps) {
    if (!MENTIONS_OVEN.test(step)) continue;
    const t = step.match(TEMPERATURE);
    if (!t) continue;
    const temperature = t[0].toLowerCase().startsWith("gas")
      ? t[0].replace(/^gas\s*mark/i, "gas mark")
      : `${t[1]}°${(t[2] ?? "C").charAt(0).toUpperCase()}${/fan/i.test(t[0]) ? (t[3] ? ` (${t[3]}°${t[4]!.toUpperCase()} fan)` : " fan") : ""}`;
    return { ...recipe, prepSteps: [`Heat the oven to ${temperature}.`, ...recipe.prepSteps] };
  }
  return recipe;
}
