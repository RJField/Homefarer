import { z } from "zod";

/**
 * The language a household's imported recipes are written in. When AI reads
 * an imported recipe, it either keeps the language of the source (null, the
 * default) or translates the recipe into the language chosen here. The app's
 * own rules, used without AI, never translate.
 */
export const RECIPE_LANGUAGES = [
  { code: "en", label: "English" },
  { code: "de", label: "German", native: "Deutsch" },
  { code: "fr", label: "French", native: "Français" },
  { code: "es", label: "Spanish", native: "Español" },
  { code: "it", label: "Italian", native: "Italiano" },
  { code: "nl", label: "Dutch", native: "Nederlands" },
  { code: "pt", label: "Portuguese", native: "Português" },
  { code: "pl", label: "Polish", native: "Polski" },
  { code: "sv", label: "Swedish", native: "Svenska" },
  { code: "da", label: "Danish", native: "Dansk" },
] as const satisfies readonly { code: string; label: string; native?: string }[];

export type RecipeLanguage = (typeof RECIPE_LANGUAGES)[number]["code"];

/** A language code from the list, or null to keep each recipe in the language it came in. */
export const recipeLanguageSchema = z.enum(RECIPE_LANGUAGES.map((l) => l.code) as [RecipeLanguage, ...RecipeLanguage[]]).nullable();

/** "German", for a code from the list; null for none. */
export function recipeLanguageName(code: string | null | undefined): string | null {
  return RECIPE_LANGUAGES.find((l) => l.code === code)?.label ?? null;
}
