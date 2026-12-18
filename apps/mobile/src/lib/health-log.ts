import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  healthMeal,
  pastMealsToSend,
  plannedMealTime,
  recipeNutrition,
  type HealthMeal,
  type MealSlot,
  type Nutrients,
} from '@homefarer/shared';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { api } from './api';
import { addDays, maxDay, toDay, today } from './dates';
import { healthStore, type LoggedMeal } from './health';
import { keys } from './queries';

/**
 * Sending planned meals to this phone's health store (Apple Health or Health
 * Connect) once they've been eaten, and the log of what was sent so the person
 * can review it: change the servings, remove a meal, or send a removed one
 * again. It's per phone, kept on the phone only: what someone ate never goes
 * to the server.
 */

/** One planned meal as it was sent. */
export interface SentMeal extends LoggedMeal {
  mealId: string;
  title: string;
  day: string;
  slot: MealSlot;
  portions: number;
  /** For one serving, so changing the servings needs no recipe. */
  perServing: Nutrients;
  /** What was sent: perServing times portions. */
  nutrients: Nutrients;
  sentAt: string;
}

/** A sent meal the person took back out. It stays in the log, and isn't sent again by itself. */
export type RemovedMeal = Omit<SentMeal, 'records' | 'sentAt'> & { removedAt: string };

export interface HealthLog {
  /** Sending is on for this phone. */
  on: boolean;
  /** When it was turned on: meals before this aren't sent. */
  since: string | null;
  sent: Record<string, SentMeal>;
  removed: Record<string, RemovedMeal>;
  /** Why the last try stopped, such as permission taken away in the Health app. */
  problem: string | null;
}

const KEY = 'homefarer.health-log.v2';
/** How far back the log goes, and how far back a phone that was off for a while catches up. */
const KEEP_DAYS = 30;
const CATCH_UP_DAYS = 7;

const EMPTY: HealthLog = { on: false, since: null, sent: {}, removed: {}, problem: null };
const LOG_KEY = ['health-log'] as const;

async function read(): Promise<HealthLog> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? { ...EMPTY, ...(JSON.parse(raw) as Partial<HealthLog>) } : EMPTY;
  } catch {
    return EMPTY;
  }
}

async function write(qc: QueryClient, log: HealthLog) {
  const cutoff = addDays(today(), -KEEP_DAYS);
  const keep = <T extends { day: string }>(r: Record<string, T>) =>
    Object.fromEntries(Object.entries(r).filter(([, m]) => m.day >= cutoff));
  const kept = { ...log, sent: keep(log.sent), removed: keep(log.removed) };
  await AsyncStorage.setItem(KEY, JSON.stringify(kept));
  qc.setQueryData(LOG_KEY, kept);
}

/** The log, for the settings card and the review screen. Not cached between launches: the phone's storage is the copy. */
export const useHealthLog = () => useQuery({ queryKey: LOG_KEY, queryFn: read, staleTime: Infinity, gcTime: Infinity });

const scaled = (perServing: Nutrients, portions: number, m: { title: string; day: string; slot: MealSlot }): HealthMeal =>
  healthMeal({ name: m.title, perServing, portions, kind: m.slot, start: plannedMealTime(m.day, m.slot) });

/** Turns sending on (asking the health store for permission) or off. Off keeps the log and what was sent. */
export async function setSending(qc: QueryClient, on: boolean): Promise<boolean> {
  const log = await read();
  if (on && !(await healthStore.authorize())) {
    await write(qc, {
      ...log,
      on: false,
      problem: `${healthStore.name ?? 'The health app'} didn't allow Homefarer to add meals.`,
    });
    return false;
  }
  // Turned on today, today's meals that have passed count too.
  const since = on ? (log.since ?? plannedMealTime(today(), 'breakfast').toISOString()) : log.since;
  await write(qc, { ...log, on, since, problem: null });
  if (on) await sendPastMeals(qc);
  return true;
}

let running: Promise<void> | null = null;

/** Sends every planned meal whose time has passed and that isn't in the log yet. Safe to call often. */
export function sendPastMeals(qc: QueryClient): Promise<void> {
  running ??= send(qc).finally(() => {
    running = null;
  });
  return running;
}

async function send(qc: QueryClient) {
  if (!healthStore.name) return;
  let log = await read();
  if (!log.on || !log.since) return;
  if ((await healthStore.status()) !== 'ready') return;

  const now = new Date();
  const from = maxDay(toDay(new Date(log.since)), addDays(today(), -CATCH_UP_DAYS));
  const plan = await qc.fetchQuery({ queryKey: keys.planRange(from, today()), queryFn: () => api.mealPlan(from, today()) });
  const due = pastMealsToSend(plan, {
    now,
    since: new Date(log.since),
    handled: new Set([...Object.keys(log.sent), ...Object.keys(log.removed)]),
  });

  for (const meal of due) {
    try {
      const recipe = await qc.fetchQuery({ queryKey: keys.recipe(meal.recipeId!), queryFn: () => api.recipe(meal.recipeId!) });
      const n = recipeNutrition(recipe.ingredients, recipe.servings);
      // Nothing in the recipe could be read: there's no estimate to send.
      if (!n.coverage.read) continue;
      const out = scaled(n.perServing, 1, meal);
      const logged = await healthStore.logMeal(out);
      log = {
        ...log,
        problem: null,
        sent: {
          ...log.sent,
          [meal.id]: {
            ...logged,
            mealId: meal.id,
            title: meal.title,
            day: meal.day,
            slot: meal.slot,
            portions: out.portions,
            perServing: n.perServing,
            nutrients: out.nutrients,
            sentAt: new Date().toISOString(),
          },
        },
      };
      await write(qc, log);
    } catch (e) {
      await write(qc, { ...log, problem: e instanceof Error ? e.message : String(e) });
      return;
    }
  }
}

const mealFields = (m: SentMeal | RemovedMeal) => ({
  mealId: m.mealId,
  title: m.title,
  day: m.day,
  slot: m.slot,
  portions: m.portions,
  perServing: m.perServing,
  nutrients: m.nutrients,
});

const without = <T>(r: Record<string, T>, id: string) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== id));

/** Takes a sent meal back out of the health store. It stays in the log as removed and isn't sent again by itself. */
export async function removeSent(qc: QueryClient, mealId: string) {
  const log = await read();
  const sent = log.sent[mealId];
  if (!sent) return;
  await healthStore.undo(sent);
  await write(qc, {
    ...log,
    sent: without(log.sent, mealId),
    removed: { ...log.removed, [mealId]: { ...mealFields(sent), removedAt: new Date().toISOString() } },
  });
}

/** Sends a meal again with this many servings: replaces what was sent, or puts back a removed meal. */
export async function resend(qc: QueryClient, mealId: string, portions: number) {
  const log = await read();
  const old = log.sent[mealId];
  const was = old ?? log.removed[mealId];
  if (!was) return;
  const out = scaled(was.perServing, portions, was);
  const logged = await healthStore.logMeal(out);
  if (old) await healthStore.undo(old);
  await write(qc, {
    ...log,
    removed: without(log.removed, mealId),
    sent: {
      ...log.sent,
      [mealId]: {
        ...mealFields(was),
        ...logged,
        portions: out.portions,
        nutrients: out.nutrients,
        sentAt: new Date().toISOString(),
      },
    },
  });
}

/**
 * Sends past meals while the app is open: on launch, whenever it comes back
 * to the front, and every quarter hour, so a meal goes in soon after its time.
 */
export function useSendPastMeals(signedIn: boolean) {
  const qc = useQueryClient();
  useEffect(() => {
    if (!signedIn || !healthStore.name) return;
    const go = () => void sendPastMeals(qc).catch(() => {});
    go();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && go());
    const timer = setInterval(go, 15 * 60_000);
    return () => {
      sub.remove();
      clearInterval(timer);
    };
  }, [qc, signedIn]);
}
