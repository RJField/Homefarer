import type { PhotoImportInfo, RecipeDraft, RenamedIngredient } from '@homefarer/shared';

/** An imported recipe, with how it was read. */
export type ImportedDraft = RecipeDraft & {
  importedWith?: 'ai' | 'rules';
  notice?: string | null;
  /** Ingredients the AI gave the household's own name. */
  renamed?: RenamedIngredient[];
  /** Read from photos: what couldn't be read clearly, and the pages on the device to compare against. */
  photos?: PhotoImportInfo & { uris?: string[] };
};

/** Hands an imported recipe from the import screen to the check-and-save screen. Cleared once it's saved. */
let pending: ImportedDraft | null = null;

export function setDraft(draft: ImportedDraft | null): void {
  pending = draft;
}

/** Safe to call while rendering: React may render the screen more than once before showing it. */
export function pendingDraft(): ImportedDraft | null {
  return pending;
}
