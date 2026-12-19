import type { PhotoImportInfo, RecipeDraft } from '@homefarer/shared';

/** An imported recipe, with how it was read. */
export type ImportedDraft = RecipeDraft & {
  importedWith?: 'ai' | 'rules';
  notice?: string | null;
  /** Read from photos: what couldn't be read clearly, and the pages on the device to compare against. */
  photos?: PhotoImportInfo & { uris?: string[] };
};

/** Hands an imported recipe from the import screen to the check-and-save screen. */
let pending: ImportedDraft | null = null;

export function setDraft(draft: ImportedDraft | null): void {
  pending = draft;
}

export function takeDraft(): ImportedDraft | null {
  const d = pending;
  pending = null;
  return d;
}
