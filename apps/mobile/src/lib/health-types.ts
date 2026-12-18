import type { HealthMeal } from '@homefarer/shared';

/**
 * Where the phone keeps health data, and whether Homefarer can write a meal to it now.
 * - ready: it can (once the person has allowed it with authorize()).
 * - expo-go: the store needs Homefarer's own app build; Expo Go can't reach it.
 * - needs-install: Android without Health Connect installed or up to date.
 * - unavailable: no health store here (the web app, or an iPad without Health).
 */
export type HealthStatus = 'ready' | 'expo-go' | 'needs-install' | 'unavailable';

/** What a logged meal wrote, so it can be taken back out. */
export interface LoggedMeal {
  records: { type: string; id: string }[];
}

export interface HealthStore {
  /** The store's name as people know it, or null where there's none. */
  name: 'Apple Health' | 'Health Connect' | null;
  status(): Promise<HealthStatus>;
  /** Asks the person to let Homefarer add nutrition. True when it may. */
  authorize(): Promise<boolean>;
  /** Writes the meal. Throws HealthDeniedError when Homefarer isn't allowed to; it never asks by itself. */
  logMeal(meal: HealthMeal): Promise<LoggedMeal>;
  /** Deletes what logMeal wrote. */
  undo(logged: LoggedMeal): Promise<void>;
  /** Opens the place where people manage what Homefarer may write, if the store has one. */
  openSettings?: () => void;
}

export class HealthDeniedError extends Error {
  constructor(store: string) {
    super(`${store} didn't allow Homefarer to add nutrition. You can turn it on in ${store}'s settings.`);
    this.name = 'HealthDeniedError';
  }
}
