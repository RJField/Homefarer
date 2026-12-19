import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Where someone is in cook mode, kept on the device so leaving (or the phone
 * locking, or the app closing) doesn't lose their place. The recipe page
 * offers to pick up from it. Kept for half a day: past that, it's another meal.
 */

export interface CookTimer {
  id: string;
  /** "15 min". */
  label: string;
  /** What's cooking: "Tomatoes", "Oven", "Step 6" (see timerName). Missing on timers saved before there were names. */
  name?: string;
  /** The step it was started from, counted across prep and cooking from 0. */
  step: number;
  /** When it goes off, in ms since 1970; null while paused. */
  endsAt: number | null;
  /** While paused: how many ms were left. */
  left: number | null;
}

export interface CookProgress {
  /** Which page of cook mode (see cookPages). */
  page: number;
  servings: number;
  /** The ingredients ticked off as there, by index. */
  have: number[];
  timers: CookTimer[];
  savedAt: number;
}

/** After this long, a half-cooked recipe isn't offered to pick up again. */
export const KEEP_FOR = 12 * 60 * 60 * 1000;

const key = (recipeId: string) => `homefarer-cook:${recipeId}`;

/** Saved progress from what was stored, or null when it's missing, damaged or stale. */
export function parseProgress(raw: string | null, now: number): CookProgress | null {
  if (!raw) return null;
  try {
    const p = JSON.parse(raw) as Partial<CookProgress>;
    const ints = (xs: unknown) => Array.isArray(xs) && xs.every((x) => Number.isInteger(x));
    if (!Number.isInteger(p.page) || p.page! < 0 || !Number.isFinite(p.servings) || !ints(p.have) || !Array.isArray(p.timers)) return null;
    if (typeof p.savedAt !== 'number' || now - p.savedAt > KEEP_FOR) return null;
    const timers = p.timers.filter(
      (t): t is CookTimer =>
        !!t && typeof t.id === 'string' && typeof t.label === 'string' && (t.name === undefined || typeof t.name === 'string') && Number.isInteger(t.step) && (typeof t.endsAt === 'number' || typeof t.left === 'number'),
    );
    return { page: p.page!, servings: p.servings!, have: p.have!, timers, savedAt: p.savedAt };
  } catch {
    return null;
  }
}

export async function loadProgress(recipeId: string): Promise<CookProgress | null> {
  try {
    return parseProgress(await AsyncStorage.getItem(key(recipeId)), Date.now());
  } catch {
    return null;
  }
}

export async function saveProgress(recipeId: string, progress: Omit<CookProgress, 'savedAt'>): Promise<void> {
  await AsyncStorage.setItem(key(recipeId), JSON.stringify({ ...progress, savedAt: Date.now() })).catch(() => undefined);
}

export async function clearProgress(recipeId: string): Promise<void> {
  await AsyncStorage.removeItem(key(recipeId)).catch(() => undefined);
}

/** Ms left on a timer: counting down, or held while paused. Below zero once it has gone off. */
export function timeLeft(t: CookTimer, now: number): number {
  return t.endsAt !== null ? t.endsAt - now : (t.left ?? 0);
}
