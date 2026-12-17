import { buildMiseEnPlace, formatIngredient, parseIngredientLine, type RecipeDraft } from "@homefarer/shared";

import { decodeEntities } from "./schema-org";

/**
 * Reads a recipe from plain text, such as the text of a PDF, without AI.
 * It looks for an "Ingredients" heading and a "Method" (or "Instructions",
 * "Directions", "Steps") heading. Anything else is left for the person to
 * tidy up in the editor.
 */
const INGREDIENTS = /^(ingredients?|you will need|zutaten)\s*:?$/i;
const METHOD = /^(method|instructions?|directions?|preparation|steps|zubereitung|cooking steps)\s*:?$/i;
const PREP = /^(mise en place|before you start|prep)\s*:?$/i;
const STEP_START = /^(?:step\s*)?\d{1,2}[.)]\s+|^[•\-–*]\s+/i;
const BULLET = /^(?:[•\-–*▢□☐]|\[\s?\])\s*/;

/** "Prep 10 min", "Cook time: 1 h 15 min" -> minutes. */
function timeAfter(label: RegExp, text: string): number | null {
  const m = new RegExp(`${label.source}[^0-9]{0,12}(?:(\\d+)\\s*h(?:ours?|rs?)?)?\\s*(?:(\\d+)\\s*m(?:in(?:ute)?s?)?)?`, "i").exec(text);
  if (!m || (!m[1] && !m[2])) return null;
  return Number(m[1] ?? 0) * 60 + Number(m[2] ?? 0);
}

export function recipeFromText(text: string): RecipeDraft | null {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const ingAt = lines.findIndex((l) => INGREDIENTS.test(l));
  const methodAt = lines.findIndex((l, i) => i > ingAt && METHOD.test(l));
  if (ingAt < 0 || methodAt < 0) return null;

  const before = lines.slice(0, ingAt);
  const title = before.find((l) => l.length >= 3 && l.length <= 120 && !/^(serves|servings|makes|prep|cook)/i.test(l));
  if (!title) return null;
  const header = lines.slice(0, ingAt).join(" ");
  const servingsMatch = /\b(?:serves|servings:?|makes)\s*(\d{1,3})|(\d{1,3})\s*(?:servings|portions)/i.exec(lines.slice(0, methodAt).join(" "));
  const servings = Number(servingsMatch?.[1] ?? servingsMatch?.[2] ?? 4);

  // Ingredients, with sub-headings ("For the sauce:") kept as groups.
  const ingredients: RecipeDraft["ingredients"] = [];
  const prepFromSource: string[] = [];
  let group: string | null = null;
  let inPrep = false;
  for (const line of lines.slice(ingAt + 1, methodAt)) {
    if (PREP.test(line)) {
      inPrep = true;
      continue;
    }
    const bare = line.replace(BULLET, "");
    if (inPrep) {
      if (!/^do all of this before/i.test(bare)) prepFromSource.push(bare.replace(STEP_START, ""));
      continue;
    }
    if (/^(for the .+|.+:)$/i.test(bare) && !/\d/.test(bare)) {
      group = bare.replace(/:$/, "").slice(0, 100);
      continue;
    }
    ingredients.push({ ...parseIngredientLine(bare), group });
  }

  // Steps: a numbered or bulleted line starts a step; other lines continue it.
  const steps: string[] = [];
  for (const line of lines.slice(methodAt + 1)) {
    if (STEP_START.test(line) || steps.length === 0) steps.push(line.replace(STEP_START, ""));
    else steps[steps.length - 1] += ` ${line}`;
  }

  return {
    title: title.slice(0, 200),
    description: null,
    servings: servings >= 1 && servings <= 100 ? servings : 4,
    prepMinutes: timeAfter(/\bprep(?:aration)?(?: time)?/, header),
    cookMinutes: timeAfter(/\bcook(?:ing)?(?: time)?/, header),
    ingredients: ingredients.slice(0, 200),
    prepSteps: prepFromSource.length > 0 ? prepFromSource : buildMiseEnPlace(ingredients),
    steps: steps.map((s) => s.slice(0, 4000)).slice(0, 200),
    tags: [],
    sourceUrl: null,
    imageUrl: null,
  };
}

/** Writes a draft back out as text, to hand to the AI for the mise en place rewrite. */
export function draftToText(d: RecipeDraft): string {
  const parts = [d.title, d.description ?? "", `Serves ${d.servings}`];
  if (d.prepMinutes) parts.push(`Prep: ${d.prepMinutes} minutes`);
  if (d.cookMinutes) parts.push(`Cook: ${d.cookMinutes} minutes`);
  parts.push("", "Ingredients");
  let group: string | null = null;
  for (const i of d.ingredients) {
    if (i.group !== group && i.group) parts.push(`${i.group}:`);
    group = i.group;
    parts.push(`- ${formatIngredient(i)}${i.note ? `, ${i.note}` : ""}`);
  }
  parts.push("", "Method", ...d.steps.map((s, n) => `${n + 1}. ${s}`));
  if (d.tags.length) parts.push("", `Tags: ${d.tags.join(", ")}`);
  return parts.filter((p, i) => p !== "" || i > 2).join("\n");
}

/** Visible text of a web page, for pages that don't publish recipe data. */
export function pageText(html: string): string {
  const main = /<(main|article)\b[\s\S]*?<\/\1>/i.exec(html)?.[0] ?? html;
  const text = main
    .replace(/<(script|style|noscript|svg|nav|footer|header|form)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<\/(p|div|li|h[1-6]|tr|br)>|<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ");
  return decodeEntities(text)
    .replace(/[ \t\u00a0]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
}
