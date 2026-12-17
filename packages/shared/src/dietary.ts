import { z } from "zod";
import { ingredientKey } from "./ingredients";

/**
 * Dietary needs: the well-known diets, allergies and faith rules a person can
 * pick, plus single ingredients they avoid. Each one is either a must ("Sam
 * is allergic to peanuts") or a preference ("Alex would rather not have
 * mushrooms"). Meals are checked against everyone who eats them by matching
 * ingredient names, without AI, so the check is quick, private and the same
 * everywhere. It catches the usual words; it can't read labels, so it is a
 * reminder to look, not a guarantee.
 */

export type DietGroupKind = "diet" | "allergy" | "faith";

export interface DietGroup {
  key: string;
  /** How the person describes themselves: "Vegetarian", "Peanut allergy". */
  label: string;
  /** What a clashing meal has: "meat or fish", "peanuts". */
  conflict: string;
  kind: DietGroupKind;
}

// ---- Word lists --------------------------------------------------------------------------
//
// Words are matched whole, in the singular or plural ("egg" doesn't match
// "eggplant", "nut" doesn't match "nutmeg"). Names are lowercased, accents and
// punctuation removed first, so "crème fraîche" is "creme fraiche" and
// "gluten-free" is "gluten free". A few German words are here because recipes
// are imported in German too.

const MEAT = [
  "meat", "beef", "steak", "mince", "veal", "pork", "bacon", "ham", "lamb", "mutton", "venison", "goat meat",
  "chicken", "turkey", "duck", "goose", "quail", "rabbit", "sausage", "chorizo", "salami", "pepperoni",
  "prosciutto", "pancetta", "guanciale", "lard", "gelatin", "gelatine", "meatball", "brisket", "oxtail",
  "liver", "bone broth", "hot dog", "frankfurter", "bratwurst", "pastrami", "jerky", "suet", "tallow",
  "hackfleisch", "hack", "rindfleisch", "schweinefleisch", "hahnchen", "huhn", "schinken", "speck", "wurst",
];
const FISH = [
  "fish", "salmon", "tuna", "cod", "haddock", "halibut", "trout", "sardine", "anchovy", "mackerel", "tilapia",
  "snapper", "sea bass", "bass", "herring", "swordfish", "sole", "pollock", "catfish", "mahi mahi", "caviar",
  "roe", "bonito", "dashi", "worcestershire", "fish sauce", "lachs", "thunfisch", "sardelle", "sardellen",
];
const SHELLFISH = [
  "shrimp", "prawn", "crab", "lobster", "crayfish", "langoustine", "scallop", "mussel", "clam", "oyster",
  "squid", "calamari", "octopus", "cockle", "whelk", "oyster sauce", "garnele", "garnelen", "krabbe", "krabben",
];
const DAIRY = [
  "milk", "butter", "buttermilk", "cream", "sour cream", "cheese", "yogurt", "yoghurt", "ghee", "whey", "casein",
  "kefir", "parmesan", "parmigiano", "pecorino", "mozzarella", "cheddar", "feta", "ricotta", "mascarpone", "brie",
  "camembert", "gouda", "gruyere", "emmental", "halloumi", "paneer", "creme fraiche", "half and half",
  "quark", "ice cream", "custard", "burrata", "provolone", "manchego", "milch", "sahne", "kase", "joghurt",
];
const EGG = ["egg", "egg yolk", "egg white", "mayonnaise", "mayo", "meringue", "aioli", "ei", "eier", "eigelb"];
const GLUTEN = [
  "wheat", "flour", "bread", "breadcrumb", "panko", "pasta", "spaghetti", "linguine", "fettuccine", "tagliatelle",
  "penne", "rigatoni", "fusilli", "macaroni", "lasagna", "lasagne", "orzo", "noodle", "udon", "ramen", "couscous",
  "bulgur", "barley", "rye", "spelt", "farro", "semolina", "seitan", "soy sauce", "beer", "malt", "pita", "naan",
  "bagel", "croissant", "brioche", "baguette", "cracker", "biscuit", "pastry", "puff pastry", "filo", "phyllo",
  "wonton", "crouton", "pizza", "dough", "tortellini", "ravioli", "gnocchi", "mehl", "weizen", "nudeln", "dinkel",
];
const PEANUT = ["peanut", "groundnut", "satay", "erdnuss", "erdnusse"];
const TREE_NUT = [
  "nut", "almond", "walnut", "cashew", "pecan", "pistachio", "hazelnut", "macadamia", "pine nut", "brazil nut",
  "chestnut", "praline", "marzipan", "frangipane", "nougat", "mandel", "mandeln", "nuss", "nusse", "walnuss", "walnusse", "haselnuss", "haselnusse",
];
const SOY = ["soy", "soya", "soybean", "tofu", "tempeh", "edamame", "miso", "tamari", "soy sauce", "soja"];
const SESAME = ["sesame", "tahini", "halva", "halvah", "sesam"];
const CELERY = ["celery", "celeriac", "sellerie"];
const MUSTARD = ["mustard", "dijon", "senf"];
const PORK = [
  "pork", "bacon", "ham", "prosciutto", "pancetta", "guanciale", "chorizo", "salami", "pepperoni", "lard",
  "gelatin", "gelatine", "sausage", "spare rib", "schinken", "speck", "schweinefleisch",
];
const ALCOHOL = [
  "wine", "beer", "rum", "vodka", "brandy", "whisky", "whiskey", "bourbon", "sherry", "sake", "mirin", "liqueur",
  "cognac", "gin", "tequila", "champagne", "prosecco", "vermouth", "marsala", "kirsch", "cointreau", "amaretto",
  "wein", "bier",
];

/** Things that sound like it but aren't: "coconut milk" isn't dairy, "cream of tartar" isn't cream. */
const NOT_DAIRY = [
  /\b(coconut|almond|oat|soy|soya|rice|cashew|hazelnut|nut|plant|vegan|dairy free|non dairy|vegetable)( \w+)? (milk|cream|butter|yogh?urt|cheese|creme fraiche)s?\b/g,
  /\b(peanut|nut|almond|cashew|cocoa|cacao|shea|apple|sunflower|seed) butters?\b/g,
  /\bbutter ?beans?\b/g, /\bbutternut\b/g, /\bcream of tartar\b/g, /\bbutterhead\b/g,
];
const NOT_GLUTEN = [
  /\b(rice|almond|coconut|corn|maize|tapioca|chickpea|gram|buckwheat|potato|cassava|sorghum|millet|teff|quinoa|oat|banana|arrowroot|soy|lentil) (flour|noodles?|pasta|bread|crackers?)\b/g,
  /\b(rice|glass|cellophane|bean thread|shirataki|kelp|zucchini|courgette) noodles?\b/g,
  /\bgluten free [\w ]+/g, /\brice paper\b/g,
];
const NOT_MEAT = [/\b(vegan|vegetarian|plant based|meatless|meat free|veggie|soy|beyond|impossible) \w+( \w+)?/g, /\bnut ?meat\b/g];
const NOT_EGG = [/\b(vegan|egg free|eggless) \w+/g];
const NOT_PEANUT: RegExp[] = [/\bpeanut free \w+/g];
const NOT_TREE_NUT = [/\b(nut free|tiger nut|coconut|nutmeg|butternut|doughnut|donut)\b/g];
const NOT_SHELLFISH = [/\boyster mushrooms?\b/g, /\bcrab apples?\b/g, /\bimitation crab\b/g];
const NOT_ALCOHOL = [/\b(\w+ )?wine vinegar\b/g, /\b(ginger|root) beer\b/g, /\bnon alcoholic \w+/g, /\balcohol free \w+/g, /\bcooking sake free\b/g];
const NOT_PORK = [/\b(chicken|turkey|beef|lamb|vegan|vegetarian|plant based|veggie|halal) (sausages?|bacon|ham|salami|pepperoni|chorizo)\b/g, /\b(halal|beef|fish|vegan|agar) gelatine?\b/g];
const NOT_SOY: RegExp[] = [/\bsoy free \w+/g];
const NOT_CELERY = [/\bcelery free\b/g];

interface Rule {
  terms: string[];
  not?: RegExp[];
}

interface GroupRules extends DietGroup {
  rules: Rule[];
  /** Clashes only when the meal has one of each, such as meat with dairy. */
  together?: [Rule, Rule];
}

const meat: Rule = { terms: MEAT, not: NOT_MEAT };
const fish: Rule = { terms: FISH, not: NOT_MEAT };
const shellfish: Rule = { terms: SHELLFISH, not: [...NOT_SHELLFISH, ...NOT_MEAT] };
const dairy: Rule = { terms: DAIRY, not: NOT_DAIRY };
const egg: Rule = { terms: EGG, not: NOT_EGG };
const pork: Rule = { terms: PORK, not: [...NOT_PORK, ...NOT_MEAT] };
const alcohol: Rule = { terms: ALCOHOL, not: NOT_ALCOHOL };

const GROUP_RULES: GroupRules[] = [
  { key: "vegetarian", label: "Vegetarian", conflict: "meat or fish", kind: "diet", rules: [meat, fish, shellfish] },
  {
    key: "vegan", label: "Vegan", conflict: "animal products", kind: "diet",
    rules: [meat, fish, shellfish, dairy, egg, { terms: ["honey"] }],
  },
  { key: "pescatarian", label: "Pescatarian", conflict: "meat", kind: "diet", rules: [meat] },
  { key: "gluten", label: "Gluten-free", conflict: "gluten", kind: "allergy", rules: [{ terms: GLUTEN, not: NOT_GLUTEN }] },
  { key: "dairy", label: "Dairy-free", conflict: "dairy", kind: "allergy", rules: [dairy] },
  { key: "egg", label: "Egg allergy", conflict: "egg", kind: "allergy", rules: [egg] },
  { key: "peanut", label: "Peanut allergy", conflict: "peanuts", kind: "allergy", rules: [{ terms: PEANUT, not: NOT_PEANUT }] },
  { key: "tree_nut", label: "Tree nut allergy", conflict: "tree nuts", kind: "allergy", rules: [{ terms: TREE_NUT, not: NOT_TREE_NUT }] },
  { key: "shellfish", label: "Shellfish allergy", conflict: "shellfish", kind: "allergy", rules: [shellfish] },
  { key: "fish", label: "Fish allergy", conflict: "fish", kind: "allergy", rules: [fish] },
  { key: "soy", label: "Soy allergy", conflict: "soy", kind: "allergy", rules: [{ terms: SOY, not: NOT_SOY }] },
  { key: "sesame", label: "Sesame allergy", conflict: "sesame", kind: "allergy", rules: [{ terms: SESAME }] },
  { key: "celery", label: "Celery allergy", conflict: "celery", kind: "allergy", rules: [{ terms: CELERY, not: NOT_CELERY }] },
  { key: "mustard", label: "Mustard allergy", conflict: "mustard", kind: "allergy", rules: [{ terms: MUSTARD }] },
  { key: "halal", label: "Halal", conflict: "pork or alcohol", kind: "faith", rules: [pork, alcohol] },
  {
    key: "kosher", label: "Kosher", conflict: "pork, shellfish or meat with dairy", kind: "faith",
    rules: [pork, shellfish], together: [meat, dairy],
  },
  { key: "no_pork", label: "No pork", conflict: "pork", kind: "faith", rules: [pork] },
  { key: "no_alcohol", label: "No alcohol", conflict: "alcohol", kind: "faith", rules: [alcohol] },
];

export const DIET_GROUPS: readonly DietGroup[] = GROUP_RULES.map(({ key, label, conflict, kind }) => ({ key, label, conflict, kind }));
export const DIET_GROUP_KEYS = GROUP_RULES.map((g) => g.key) as [string, ...string[]];
export const DIET_GROUP_KIND_LABEL: Record<DietGroupKind, string> = {
  diet: "Diets",
  allergy: "Allergies and intolerances",
  faith: "Faith and lifestyle",
};

export function dietGroup(key: string): DietGroup | undefined {
  return DIET_GROUPS.find((g) => g.key === key);
}

// ---- What a person saves -----------------------------------------------------------------

export const dietaryNeedsSchema = z.object({
  /** Groups picked, each a must (true) or a preference (false). */
  groups: z
    .array(z.object({ key: z.enum(DIET_GROUP_KEYS), strict: z.boolean().default(true) }))
    .max(DIET_GROUP_KEYS.length)
    .default([])
    .transform((gs) => gs.filter((g, i) => gs.findIndex((o) => o.key === g.key) === i)),
  /** Single ingredients, in the person's words: "mushrooms", "coriander". */
  ingredients: z
    .array(z.object({ name: z.string().trim().min(1).max(60), strict: z.boolean().default(false) }))
    .max(50)
    .default([])
    .transform((is) => is.filter((g, i) => is.findIndex((o) => ingredientKey(o.name) === ingredientKey(g.name)) === i)),
});
export type DietaryNeeds = z.infer<typeof dietaryNeedsSchema>;

export const NO_DIETARY_NEEDS: DietaryNeeds = { groups: [], ingredients: [] };

// ---- Matching ----------------------------------------------------------------------------

/** Lowercase, no accents, words separated by single spaces. */
export function normalizeFoodText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/ß/g, "ss")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Matches a word or phrase whole, singular or plural: "anchovy" finds "anchovies", "egg" finds "eggs". */
function termPattern(term: string): string {
  const t = normalizeFoodText(term);
  if (/[^aeiou]y$/.test(t)) return `${escape(t.slice(0, -1))}(?:y|ies)`;
  if (t.endsWith("f")) return `${escape(t)}(?:s)?|${escape(t.slice(0, -1))}ves`;
  return `${escape(t)}(?:s|es)?`;
}

const ruleCache = new Map<Rule, RegExp>();
function ruleRegex(rule: Rule): RegExp {
  let re = ruleCache.get(rule);
  if (!re) {
    // Longest first, so "soy sauce" is reported rather than "soy".
    const terms = [...rule.terms].sort((a, b) => b.length - a.length);
    re = new RegExp(`(?:^| )(?:${terms.map(termPattern).join("|")})(?= |$)`);
    ruleCache.set(rule, re);
  }
  return re;
}

function ruleMatches(rule: Rule, text: string): boolean {
  let t = ` ${text} `;
  for (const not of rule.not ?? []) t = t.replace(not, " ");
  return ruleRegex(rule).test(t.replace(/\s+/g, " ").trim());
}

function avoidMatches(name: string, text: string): boolean {
  const wanted = normalizeFoodText(name);
  if (!wanted) return false;
  // Match the person's word as typed and in the singular, so "mushrooms" finds "mushroom".
  const forms = [...new Set([wanted, normalizeFoodText(ingredientKey(wanted))])];
  // Someone who avoids olives or peanuts may well use their oil; "olive oil" only counts if they say so.
  const oil = / oils?$/.test(wanted) ? "" : "(?! oils?(?: |$))";
  return new RegExp(`(?:^| )(?:${forms.map(termPattern).join("|")})(?= |$)${oil}`).test(text);
}

export interface DietaryConflict {
  /** The group's key, or null for a single ingredient the person avoids. */
  group: string | null;
  /** What clashes: "gluten", "peanuts", or the ingredient as the person wrote it. */
  label: string;
  /** A must (allergy, diet) rather than a preference. */
  strict: boolean;
  /** The meal's ingredients that clash, as written in the recipe. */
  ingredients: string[];
}

/**
 * Which of a person's needs a meal clashes with, given the meal's ingredient
 * names (or just its title when there's no recipe). Musts come first.
 */
export function findDietaryConflicts(needs: DietaryNeeds, ingredients: string[]): DietaryConflict[] {
  const items = ingredients.map((raw) => ({ raw, text: normalizeFoodText(raw) })).filter((i) => i.text);
  const out: DietaryConflict[] = [];

  for (const pick of needs.groups) {
    const g = GROUP_RULES.find((r) => r.key === pick.key);
    if (!g) continue;
    const hit = new Set(items.filter((i) => g.rules.some((r) => ruleMatches(r, i.text))).map((i) => i.raw));
    if (g.together) {
      const [a, b] = g.together;
      const as = items.filter((i) => ruleMatches(a, i.text));
      const bs = items.filter((i) => ruleMatches(b, i.text));
      if (as.length > 0 && bs.length > 0) for (const i of [...as, ...bs]) hit.add(i.raw);
    }
    if (hit.size > 0) out.push({ group: g.key, label: g.conflict, strict: pick.strict, ingredients: ingredients.filter((i) => hit.has(i)) });
  }

  for (const avoid of needs.ingredients) {
    const hit = items.filter((i) => avoidMatches(avoid.name, i.text)).map((i) => i.raw);
    if (hit.length > 0) out.push({ group: null, label: avoid.name, strict: avoid.strict, ingredients: [...new Set(hit)] });
  }

  return out.sort((a, b) => Number(b.strict) - Number(a.strict));
}

/** True when the person has picked nothing. */
export function hasDietaryNeeds(needs: DietaryNeeds | null | undefined): needs is DietaryNeeds {
  return Boolean(needs && (needs.groups.length > 0 || needs.ingredients.length > 0));
}
