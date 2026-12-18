import AsyncStorage from '@react-native-async-storage/async-storage';

import type { LoggedMeal } from './health';

/**
 * Which meals this phone has logged to its health store, so a card can say
 * "added" and offer to undo instead of adding the same meal twice. Kept on
 * the device only: what someone ate never goes to the server.
 */
export interface MealLogEntry extends LoggedMeal {
  /** When it was logged. */
  at: string;
  /** When the meal was eaten, as logged. */
  eatenAt: string;
  kcal: number;
  portions: number;
}

const KEY = 'homefarer.health-log.v1';
/** Entries older than this are forgotten; the meal stays in the health app. */
const KEEP_DAYS = 14;

async function readAll(): Promise<Record<string, MealLogEntry>> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Record<string, MealLogEntry>) : {};
  } catch {
    return {};
  }
}

async function writeAll(all: Record<string, MealLogEntry>) {
  const cutoff = Date.now() - KEEP_DAYS * 86_400_000;
  const kept = Object.fromEntries(Object.entries(all).filter(([, e]) => Date.parse(e.at) >= cutoff));
  await AsyncStorage.setItem(KEY, JSON.stringify(kept));
}

export async function loggedMeal(source: string): Promise<MealLogEntry | null> {
  return (await readAll())[source] ?? null;
}

export async function rememberMeal(source: string, entry: MealLogEntry) {
  const all = await readAll();
  all[source] = entry;
  await writeAll(all);
}

export async function forgetMeal(source: string) {
  const all = await readAll();
  delete all[source];
  await writeAll(all);
}
