import { buildMiseEnPlace, formatIngredient, ovenInPrep, parseIngredientLine, type RecipeDraft } from "@homefarer/shared";

import { decodeEntities } from "./schema-org";

/**
 * Reads a recipe from plain text, such as the text of a PDF, without AI.
 * It looks for an "Ingredients" heading and a "Method" (or "Instructions",
 * "Directions", "Steps") heading. When there is no method heading, as on
 * printed recipe pages that put the method beside the ingredients, the
 * paragraphs before the ingredients are the method. Blank lines separate
 * blocks of text on the page. Anything else is left for the person to tidy
 * up in the editor.
 */
const INGREDIENTS = /^(ingredients?|you will need|zutaten)(\s+(for|für)\s+[^:]{1,40})?\s*:?$/i;
const METHOD = /^(method|instructions?|directions?|preparation|steps|zubereitung|cooking steps)\s*:?$/i;
const PREP = /^(mise en place|before you start|prep)\s*:?$/i;
const STEP_START = /^(?:step\s*)?\d{1,2}[.)]\s+|^[•\-–*]\s+/i;
const BULLET = /^(?:[•\-–*▢□☐]|\[\s?\])\s*/;
/** "Chef's tip", "Notes": text after the method that isn't a step. */
const NOTES = /^((chef|cook)['’]?s )?(tips?|notes?|hints?|serving suggestions?|variations?)\s*:?$/i;
/** A step number on a line of its own, as recipe cards print them beside the step. */
const STEP_NUMBER = /^(?:step\s*)?\d{1,2}[.)]?$/i;
/** Page numbers, print dates, links and credits that browsers and sites add to printed pages. */
const PAGE_FURNITURE = [
  /^(?:.*\s)?(page|seite) \d+(?: (of|von) \d+)?$/i,
  /^\d+ (of|von) \d+$/i,
  /^\d{1,4}[./-]\d{1,2}[./-]\d{2,4},? \d{1,2}:\d{2}(?:\s*[ap]\.?m\.?)?$/i,
  /^https?:\/\/\S+$/i,
  /^(foto|photo|bild|image|picture|recipe by|rezept von|recipe from)\b.*?:/i,
];
/** Labels of the facts printed under a title: "PREP TIME", "15 mins", "YIELD", "4 Servings". */
const FACT = /^(prep|cook|total|ready|active|yield|serves|servings?|makes|difficulty|level|course|cuisine|calories)\b|^\d[\d\s–-]*(mins?|minutes?|hrs?|hours?|servings?|portions?|people)?$/i;
const PREP_LABEL = /\b(?:prep(?:aration)?(?: time)?|arbeitszeit|vorbereitung(?:szeit)?)/;
const COOK_LABEL = /\b(?:cook(?:ing)?(?: time)?|(?:koch|back|koch-\/back)zeit)/;

/** "THE BACON BASE" or "For the sauce:" -> a group name; null for anything else. */
function groupHeading(line: string): string | null {
  if (/\d/.test(line) || line.length > 60) return null;
  if (/^for the .+$|^.+:$/i.test(line)) return line.replace(/:$/, "");
  // A short line in capitals, with no amount in it, is a sub-heading.
  const letters = line.replace(/[^\p{L}]/gu, "");
  if (letters.length >= 3 && letters === letters.toUpperCase() && letters !== letters.toLowerCase()) {
    return line.charAt(0) + line.slice(1).toLowerCase();
  }
  return null;
}

const words = (s: string) =>
  s
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map((w) => w.replace(/s$/, ""));

/**
 * A letter-spaced label in capitals above a title, such as "V E G E TA R I A N"
 * or a household's name on our own exports. Text readers split those letters
 * apart, so most of its pieces are one or two letters long.
 */
function isSpacedLabel(line: string): boolean {
  if (/\p{Ll}/u.test(line)) return false;
  const pieces = line.split(" ").filter((w) => /\p{L}/u.test(w));
  return pieces.length >= 4 && pieces.filter((w) => w.length <= 2).length / pieces.length >= 0.6;
}

/** Running headers and footers: page numbers, print dates, or the title again as "… Recipe". */
function isPageFurniture(line: string, title: string): boolean {
  if (PAGE_FURNITURE.some((re) => re.test(line))) return true;
  const titleWords = new Set(words(title));
  const all = words(line);
  const own = all.filter((w) => w !== "recipe");
  return own.length < all.length && own.length >= 2 && own.every((w) => titleWords.has(w));
}

/** "Prep 10 min", "Cook time: 1 h 15 min", "Arbeitszeit ca. 1 Stunde 15 Minuten" -> minutes. */
function timeAfter(label: RegExp, text: string): number | null {
  const m = new RegExp(
    `${label.source}[^0-9]{0,12}(?:(\\d+)\\s*(?:h(?:ours?|rs?)?|std\\.?|stunden?)\\b)?\\s*(?:(\\d+)\\s*m(?:in(?:ute)?s?)?)?`,
    "i",
  ).exec(text);
  if (!m || (!m[1] && !m[2])) return null;
  return Number(m[1] ?? 0) * 60 + Number(m[2] ?? 0);
}

/** A block of prose, such as a method paragraph, rather than labels, facts or credits. */
const isProse = (block: string[]) => block.join(" ").split(" ").length >= 12 && block.some((l) => /[.!]$/.test(l));

export function recipeFromText(text: string): RecipeDraft | null {
  const raw = text.split(/\r?\n/).map((l) => l.replace(/\s+/g, " ").trim());
  const first = raw.find(Boolean) ?? "";
  // Blank lines stay, as "", to mark where one block of text ends and the next begins.
  const lines = raw.filter((l, i) => !l || !(i > raw.indexOf(first) && isPageFurniture(l, first)));
  const ingAt = lines.findIndex((l) => INGREDIENTS.test(l));
  if (ingAt < 0) return null;
  let methodAt = lines.findIndex((l, i) => i > ingAt && METHOD.test(l));

  const before = lines.slice(0, ingAt).filter((l) => !PAGE_FURNITURE.some((re) => re.test(l)));
  const candidates = before.filter(
    (l) => l.length >= 3 && l.length <= 120 && !/^(serves|servings|makes|prep|cook)/i.test(l) && !isSpacedLabel(l),
  );
  // A browser's print header ("Site: Pasta by someone") holds the real title, printed again below it.
  let title = candidates[0];
  if (!title) return null;
  const inner = candidates.slice(1).find((l) => l !== title && title!.includes(l) && /\p{L}{3}/u.test(l));
  if (inner) title = inner;
  const titleAt = before.indexOf(title);
  // A long title wraps onto the next line or two, which carry on in lower case.
  let titleEnd = titleAt;
  for (let i = titleAt + 1; !inner && i < before.length; i++) {
    const next = before[i]!;
    if (!/^\p{Ll}/u.test(next) || /[.!?:]$/.test(next) || next.length > 60 || title.length + next.length > 200) break;
    title = `${title} ${next}`;
    titleEnd = i;
  }

  // Blocks of text before the ingredients.
  const blocks: string[][] = [[]];
  for (const l of before.slice(titleEnd + 1)) {
    if (!l) blocks.push([]);
    else blocks[blocks.length - 1]!.push(l);
  }
  const prose = blocks.filter(isProse);
  // No method heading: the prose before the ingredients is the method.
  const methodBefore = methodAt < 0 && prose.length > 0;
  if (methodAt < 0 && !methodBefore) return null;
  if (methodAt < 0) methodAt = lines.length;

  // A sentence or two under the title, before the facts, describes the dish.
  const intro = methodBefore ? [] : before.slice(titleEnd + 1).filter((l) => l && !FACT.test(l) && /\p{Ll}/u.test(l) && l.split(" ").length >= 5);
  const header = before.join(" ");
  const servingsMatch = /\b(?:serves|servings:?|makes)\s*(\d{1,3})|(\d{1,3})\s*(?:servings|portions|portionen|personen)/i.exec(
    lines.slice(0, Math.min(methodAt, ingAt + 1)).join(" "),
  );
  const servings = Number(servingsMatch?.[1] ?? servingsMatch?.[2] ?? 4);

  // Ingredients, with sub-headings ("For the sauce:") kept as groups.
  const ingredients: RecipeDraft["ingredients"] = [];
  const prepFromSource: string[] = [];
  let group: string | null = null;
  let inPrep = false;
  const ingredientLines: { text: string; group: string | null }[] = [];
  for (const line of lines.slice(ingAt + 1, methodAt)) {
    if (!line) continue;
    if (PREP.test(line)) {
      inPrep = true;
      continue;
    }
    const bare = line.replace(BULLET, "");
    if (inPrep) {
      if (!/^do all of this before/i.test(bare)) prepFromSource.push(bare.replace(STEP_START, ""));
      continue;
    }
    const heading = groupHeading(bare);
    if (heading) {
      group = heading.slice(0, 100);
      continue;
    }
    // A line that wrapped: "Margarine for the dish and for" / "the apples".
    const prev = ingredientLines[ingredientLines.length - 1];
    if (prev && prev.group === group && !BULLET.test(line) && /^\p{Ll}/u.test(bare) && /(,|\b(and|or|for|of|with|und|oder|für|mit|zum|zur))$/i.test(prev.text)) {
      prev.text += ` ${bare}`;
      continue;
    }
    ingredientLines.push({ text: bare, group });
  }
  for (const { text: line, group: g } of ingredientLines) {
    // "3/4 tsp salt & 1/2 tsp black pepper" is two ingredients.
    const pair = /^(\d.*?)\s+(?:&|and|\+)\s+(\d.*)$/i.exec(line);
    for (const part of pair ? [pair[1]!, pair[2]!] : [line]) ingredients.push({ ...parseIngredientLine(part), group: g });
  }

  // Steps: a numbered or bulleted line, or a new block of text, starts a step; other lines continue it.
  // A tip or notes section after the method goes into the description.
  const steps: string[] = [];
  const notes: string[] = [];
  let newStep = false;
  let inNotes = false;
  const methodLines = methodBefore ? prose.flatMap((b) => ["", ...b]) : lines.slice(methodAt + 1);
  for (const line of methodLines) {
    if (!line) {
      newStep = !inNotes;
      continue;
    }
    if (NOTES.test(line)) {
      inNotes = true;
      notes.push(`${line.replace(/:$/, "").charAt(0)}${line.replace(/:$/, "").slice(1).toLowerCase()}:`);
      continue;
    }
    if (inNotes) {
      notes.push(line);
      continue;
    }
    if (STEP_NUMBER.test(line)) {
      newStep = true;
      continue;
    }
    // A step number printed beside a one-line step reads as "3 Build the sauce".
    const numbered = /^(\d{1,2}) (?=\p{Lu})/u.exec(line);
    if (numbered && Number(numbered[1]) === steps.length + 1) {
      steps.push(line.slice(numbered[0].length));
    } else if (newStep || STEP_START.test(line) || steps.length === 0) steps.push(line.replace(STEP_START, ""));
    else steps[steps.length - 1] += ` ${line}`;
    newStep = false;
  }
  const description = [intro.join(" "), notes.join(" ")].filter(Boolean).join("\n\n").slice(0, 2000);

  return {
    title: title.slice(0, 200),
    description: description || null,
    servings: servings >= 1 && servings <= 100 ? servings : 4,
    prepMinutes: timeAfter(PREP_LABEL, header),
    cookMinutes: timeAfter(COOK_LABEL, header),
    ingredients: ingredients.slice(0, 200),
    ...ovenInPrep({
      prepSteps: prepFromSource.length > 0 ? prepFromSource : buildMiseEnPlace(ingredients),
      steps: steps.map((s) => s.slice(0, 4000)).slice(0, 200),
    }),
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
