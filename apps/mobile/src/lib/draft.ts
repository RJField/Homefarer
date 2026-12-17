import type { RecipeDraft } from '@homefarer/shared';

/** Hands an imported recipe from the import screen to the check-and-save screen. */
let pending: RecipeDraft | null = null;

export function setDraft(draft: RecipeDraft | null): void {
  pending = draft;
}

export function takeDraft(): RecipeDraft | null {
  const d = pending;
  pending = null;
  return d;
}
