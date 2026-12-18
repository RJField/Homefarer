import type { HealthStore } from './health-types';

export * from './health-types';

/** The web app and any other platform: no health store to write to. iPhone and Android use health.ios.ts and health.android.ts. */
export const healthStore: HealthStore = {
  name: null,
  status: async () => 'unavailable',
  authorize: async () => false,
  logMeal: async () => {
    throw new Error('Sending meals to a health app needs the Homefarer app on an iPhone or Android phone.');
  },
  undo: async () => {},
};
