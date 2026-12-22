import { z } from "zod";

import type { PersonConflict } from "./api-types";
import type { GuessStage } from "./cook-scenes";
import { findDietaryConflicts, type DietaryConflict, type DietaryNeeds } from "./dietary";
import { recipeInputSchema, type RecipeDraft } from "./schemas";

/**
 * "Let's build a recipe": the cook asks a few questions, guesses what the
 * person feels like eating, and writes the recipe they confirm. Nothing is
 * kept on the server between turns: the app sends the conversation so far.
 */

/** Where it starts: from what's in the kitchen, from a craving, or wherever the cook likes. */
export const BUILD_STARTS = ["have", "craving", "surprise"] as const;
export type BuildStart = (typeof BUILD_STARTS)[number];

/** The cook guesses after this many questions, sure or not. */
export const MAX_BUILD_QUESTIONS: Record<BuildStart, number> = { have: 5, craving: 7, surprise: 3 };
/** And after this many more, once the first ideas weren't it. */
export const MORE_BUILD_QUESTIONS = 3;
export const BUILD_IDEAS = 3;
/** The tag on a recipe the AI wrote, so everyone can tell it from one somebody has cooked. */
export const AI_RECIPE_TAG = "made with ai";

const conversation = {
  start: z.enum(BUILD_STARTS),
  /** What's in the kitchen: the staples still there, and what the person added. */
  have: z.array(z.string().trim().min(1).max(100)).max(300).default([]),
  turns: z.array(z.object({ question: z.string().trim().max(400), answer: z.string().trim().min(1).max(500) })).max(40).default([]),
};

export const buildTurnSchema = z.object({
  ...conversation,
  /** Dishes suggested earlier that weren't it. */
  passed: z.array(z.string().trim().min(1).max(200)).max(60).default([]),
  /** Questions answered since the start, or since the last ideas. */
  asked: z.number().int().nonnegative().max(40).default(0),
  /** The person would like the ideas now. */
  guessNow: z.boolean().default(false),
});
export type BuildTurnInput = z.input<typeof buildTurnSchema>;

export const buildRecipeSchema = z.object({
  ...conversation,
  idea: z.object({
    title: z.string().trim().min(1).max(200),
    pitch: z.string().trim().max(400).default(""),
    ingredients: z.array(z.string().trim().max(200)).max(40).default([]),
  }),
  /** With `change`: the recipe as it stands, and what to do differently. */
  current: recipeInputSchema.omit({ householdId: true, visibility: true }).nullable().default(null),
  change: z.string().trim().max(500).default(""),
});
export type BuildRecipeInput = z.input<typeof buildRecipeSchema>;

export interface BuildIdea {
  title: string;
  pitch: string;
  minutes: number | null;
  /** Main ingredients, by plain name. */
  ingredients: string[];
  /** Cooking from what's there: what would still be missing. */
  missing: string[];
  /** Whose dietary needs it clashes with. Worth knowing, never in the way. */
  conflicts: PersonConflict[];
}

export interface BuildTurn {
  /** 0 to 100: how close the cook is to knowing. */
  closeness: number;
  /** What the cook asks next, or null when there are ideas. */
  question: { text: string; options: string[] } | null;
  /** Best guess first. */
  ideas: BuildIdea[];
  /** Clashes between what the person just asked for and someone's dietary needs. */
  headsUp: PersonConflict[];
}

export type BuiltRecipe = RecipeDraft & { conflicts: PersonConflict[] };

/** The scene for how close the cook is. */
export function guessStage(closeness: number): GuessStage {
  if (closeness >= 100) return "got_it";
  if (closeness >= 60) return "close";
  return closeness >= 25 ? "warmer" : "puzzled";
}

export const GUESS_LABEL: Record<GuessStage, string> = {
  puzzled: "No idea yet",
  warmer: "Getting warmer",
  close: "So close…",
  got_it: "Got it!",
};

/** Answers that rule something out ("no bacon", "dairy-free") don't ask for it. */
const RULES_OUT = /\b(no|not|non|none|never|without|free|avoid|except|hate|dislike|allergic|skip|vegan|vegetarian|veggie|kein|keine|keinen|ohne|nicht)\b|n['’]t\b/i;

/**
 * Which of a person's needs an answer clashes with: "something with bacon"
 * for someone who doesn't eat pork. `ingredients` holds the word that does.
 */
export function answerConflicts(needs: DietaryNeeds, answer: string): DietaryConflict[] {
  if (RULES_OUT.test(answer)) return [];
  const words = answer.split(/[^\p{L}\p{N}'’-]+/u).filter(Boolean);
  const phrases = [...words, ...words.slice(1).map((w, i) => `${words[i]} ${w}`)].sort((a, b) => a.length - b.length);
  return findDietaryConflicts(needs, [answer]).map((c) => {
    const word = phrases.find((w) => findDietaryConflicts(needs, [w]).some((x) => x.group === c.group && x.label === c.label));
    return { ...c, ingredients: word ? [word.toLowerCase()] : [] };
  });
}

/**
 * "Sam doesn't eat pork (bacon)", or about something the person just said,
 * "You asked for bacon, but Sam doesn't eat pork". A preference is softer.
 */
export function fyiText(conflict: PersonConflict, viewerId: string | undefined, about: "answer" | "dish"): string {
  const you = conflict.userId === viewerId;
  const who = you ? "you" : conflict.name;
  const what = conflict.group ? conflict.label : conflict.label.toLowerCase();
  const says = conflict.strict ? `${who} ${you ? "don't" : "doesn't"} eat ${what}` : `${who} would rather not have ${what}`;
  if (about === "answer") return conflict.ingredients[0] ? `You asked for ${conflict.ingredients[0]}, but ${says}.` : `Just so you know, ${says}.`;
  const named = conflict.ingredients.filter((i) => i.toLowerCase() !== what);
  return `${says.charAt(0).toUpperCase()}${says.slice(1)}${named.length ? ` (${named.join(", ")})` : ""}.`;
}
