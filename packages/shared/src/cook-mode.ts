import { COUNT_WORDS, singular } from "./ingredients";
import { ovenInPrep } from "./mise-en-place";

/**
 * Cook mode: a recipe one step at a time, in the kitchen. First a check that
 * everything is out, then the mise en place, a pause, the cooking, and the
 * meal. This is the part that needs no screen: the order of pages, which
 * ingredients and timer a step mentions, and which scene goes with it.
 */

export type CookPhase = "prep" | "cook";

export type CookPage =
  | { kind: "check" }
  | { kind: "step"; phase: CookPhase; text: string; /** Within its phase, from 0. */ index: number; /** Steps in its phase. */ of: number; /** Across both phases, from 0. */ number: number }
  /** Between the mise en place and the cooking, when there are both. */
  | { kind: "break" }
  | { kind: "done" };

/** Every page of cook mode for a recipe, in order. Turning the oven on is part of the prep (see ovenInPrep). */
export function cookPages(source: { prepSteps: readonly string[]; steps: readonly string[] }): CookPage[] {
  const recipe = ovenInPrep(source);
  const pages: CookPage[] = [{ kind: "check" }];
  let number = 0;
  const add = (phase: CookPhase, steps: readonly string[]) =>
    steps.forEach((text, index) => pages.push({ kind: "step", phase, text, index, of: steps.length, number: number++ }));
  add("prep", recipe.prepSteps);
  if (recipe.prepSteps.length && recipe.steps.length) pages.push({ kind: "break" });
  add("cook", recipe.steps);
  pages.push({ kind: "done" });
  return pages;
}

// ---------------------------------------------------------------------------
// Timers

export interface StepTimer {
  seconds: number;
  /** "15 min", "1 hr 30 min", "45 sec". */
  label: string;
}

const NUMBER = String.raw`(\d+(?:[.,]\d+)?|\d*\s*[¼½¾⅓⅔]|an?|one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty|thirty|forty|forty-five|sixty)`;
const UNIT = String.raw`(hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)\b`;
// "15 minutes", "10-12 mins", "10 to 12 minutes", "1½ hours", "an hour", "1 hour 20 minutes".
const DURATION = new RegExp(String.raw`\b${NUMBER}(?:\s*(?:-|–|to)\s*${NUMBER})?\s*${UNIT}(?:\s*(?:and\s*)?${NUMBER}\s*${UNIT})?`, "i");

const WORDS: Record<string, number> = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  fifteen: 15, twenty: 20, thirty: 30, forty: 40, "forty-five": 45, sixty: 60,
};
const VULGAR: Record<string, number> = { "¼": 0.25, "½": 0.5, "¾": 0.75, "⅓": 1 / 3, "⅔": 2 / 3 };

function amount(raw: string): number {
  const s = raw.trim().toLowerCase();
  if (s in WORDS) return WORDS[s]!;
  const frac = s.match(/^(\d*)\s*([¼½¾⅓⅔])$/);
  if (frac) return Number(frac[1] || 0) + VULGAR[frac[2]!]!;
  return Number(s.replace(",", "."));
}

function unitSeconds(unit: string): number {
  const u = unit.toLowerCase();
  if (u.startsWith("h")) return 3600;
  if (u.startsWith("m")) return 60;
  return 1;
}

export function timerLabel(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h === 0 && m === 0) return `${s} sec`;
  return [h ? `${h} hr` : "", m ? `${m} min` : "", !h && s ? `${s} sec` : ""].filter(Boolean).join(" ");
}

/**
 * The first length of time a step mentions, for a one-tap timer: "simmer for 15 minutes" is 15 minutes. A range
 * ("10-12 minutes") times the longer end, so nothing comes out underdone; you can always stop early.
 */
export function stepTimer(text: string): StepTimer | null {
  const m = text.match(DURATION);
  if (!m) return null;
  const [, first, upTo, unit, more, moreUnit] = m;
  // A bare "m" or "s" after a number is more often metres or a plural than time: "2 m" is rare in recipes.
  if (/^[ms]$/i.test(unit!) && !/^\d/.test(first!)) return null;
  let seconds = amount(upTo ?? first!) * unitSeconds(unit!);
  if (more && moreUnit) seconds += amount(more) * unitSeconds(moreUnit);
  seconds = Math.round(seconds);
  if (!Number.isFinite(seconds) || seconds < 5 || seconds > 24 * 3600) return null;
  return { seconds, label: timerLabel(seconds) };
}

/** "11:42", or "1:05:00" past an hour. Never negative. */
export function clockLabel(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

// ---------------------------------------------------------------------------
// Ingredients in a step

/** Words in an ingredient's name that don't say what it is: "canned tomatoes" is tomatoes. */
const NOT_THE_THING = new Set([
  "large", "medium", "small", "big", "fresh", "ripe", "whole", "of", "canned", "tinned", "dried", "frozen", "chopped",
  "sliced", "diced", "ground", "plain", "extra", "virgin", "light", "dark", "free", "range", "organic", "raw", "cooked",
  "and", "or", "for", "the", "a", "an", "to", "taste", "serve", "serving", "piece", "pieces",
]);

function words(text: string): string[] {
  return text.toLowerCase().split(/[^a-zà-öø-ÿ]+/).filter(Boolean).map(singular);
}

/**
 * The ingredients a step mentions, by their index in the recipe. An ingredient counts when any word that says what
 * it is shows up in the step: "Warm the oil" mentions "2 tbsp olive oil", "Pick the basil leaves" mentions
 * "1 basil bunch", but "Add a pinch of salt" doesn't mention "salted butter" through "salt" alone unless butter
 * is gone too, so the last word of the name (usually the thing itself) is what's tried first.
 */
export function stepIngredients(text: string, ingredients: readonly { name: string }[]): number[] {
  const said = new Set(words(text));
  const found: number[] = [];
  ingredients.forEach((ing, i) => {
    const name = words(ing.name).filter((w) => w.length > 2 && !NOT_THE_THING.has(w) && !COUNT_WORDS.has(w));
    if (name.length === 0) return;
    const head = name[name.length - 1]!;
    // "salted butter" is butter; "olive oil" is oil; "basil bunch" lost "bunch" above, so it's basil.
    if (said.has(head) || (name.length > 1 && name.slice(0, -1).some((w) => said.has(w) && !isQualifier(w)))) found.push(i);
  });
  return found;
}

/** The word for what an ingredient is, for a label: "canned tomatoes" is "tomatoes", "basil bunch" is "basil". */
function ingredientWord(name: string): string | null {
  const kept = name.toLowerCase().split(/[^a-zà-öø-ÿ]+/).filter((w) => w.length > 2 && !NOT_THE_THING.has(w) && !COUNT_WORDS.has(w) && !COUNT_WORDS.has(singular(w)));
  return kept.length ? kept[kept.length - 1]! : null;
}

/**
 * What to call a timer, so it's clear which one went off when several run at once: "Oven" for anything in the
 * oven, else the first ingredient the step mentions ("Tomatoes"), else "Step 6". Taken names get the step's
 * number: "Tomatoes, step 7".
 */
export function timerName(text: string, ingredients: readonly { name: string }[], stepNumber: number, taken: readonly string[] = []): string {
  const oven = /\b(oven|bake|baking|roast|roasting)\b/i.test(text);
  const first = stepIngredients(text, ingredients).map((i) => ingredientWord(ingredients[i]!.name)).find(Boolean);
  const word = oven ? "oven" : first;
  const name = word ? word.charAt(0).toUpperCase() + word.slice(1) : `Step ${stepNumber + 1}`;
  return taken.includes(name) ? `${name}, step ${stepNumber + 1}` : name;
}

/** Words that come before the thing and are things themselves only sometimes: "salted", "smoked", "red". */
function isQualifier(word: string): boolean {
  return /(?:ed|y)$/.test(word) || ["red", "green", "yellow", "white", "black", "brown", "sweet", "hot", "sea"].includes(word);
}

// ---------------------------------------------------------------------------
// Scenes

/**
 * The kitchen scenes cook mode has, each drawn by cook-scenes.ts with the household in it and whoever is cooking
 * doing the cooking.
 */
export const COOK_SCENES = ["gather", "chop", "prepped", "simmer", "waiting", "reading", "leaving", "dinner"] as const;
export type CookScene = (typeof COOK_SCENES)[number];

const SERVE = /\b(serve|serving|plate|plates|dish up|garnish|enjoy)\b/i;
const WAIT = /\b(bake|baking|roast|roasting|oven|grill|rest|resting|chill|chilling|cool|cooling|set aside|leave|leaving|marinate|rise|prove|proof|refrigerate|freeze)\b/i;
const HOB = /\b(simmer|boil|fry|fried|frying|sauté|saute|stir|cook|heat|warm|brown|sear|toss|melt|reduce|pan|pot|wok|hob|stove)\b/i;
const KNIFE = /\b(chop|slice|dice|mince|grate|pick|peel|cut|tear|crush|zest|shred|trim|halve|quarter|measure|weigh|mix|whisk|beat|rinse|wash|drain|crack|knead|roll)\b/i;

/** Which scene goes with a step, from what it says to do. */
export function stepScene(text: string, phase: CookPhase): CookScene {
  if (SERVE.test(text)) return "dinner";
  if (WAIT.test(text)) return "waiting";
  if (phase === "prep") return HOB.test(text) && !KNIFE.test(text) ? "simmer" : "chop";
  if (KNIFE.test(text) && !HOB.test(text)) return "chop";
  return "simmer";
}

/**
 * Who is cooking: whoever has today's cooking chore for this meal, if they're in the household, or else the person
 * who started cook mode.
 */
export function whoCooks(
  meal: { cook?: { assigneeIds: string[] } | null } | null | undefined,
  householdIds: readonly string[],
  me: string,
): string {
  const assigned = meal?.cook?.assigneeIds ?? [];
  // Several people on the chore: you, if you're one of them, since you're the one holding the phone.
  if (assigned.includes(me)) return me;
  return assigned.find((id) => householdIds.includes(id)) ?? me;
}
