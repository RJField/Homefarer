import { HEALTH_FIELDS, healthFieldValue, type HealthMeal } from '@homefarer/shared';
import Constants, { ExecutionEnvironment } from 'expo-constants';

import { HealthDeniedError, type HealthStore, type LoggedMeal } from './health-types';

export * from './health-types';

const FOOD = 'HKCorrelationTypeIdentifierFood';

/** HealthKit is a native module: loaded only when needed, and never in Expo Go, which doesn't include it. */
const inExpoGo = () => Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
const load = () => import('@kingstinct/react-native-healthkit');

/** The quantity types Homefarer writes. HealthKit asks for each one, and food entries are made of them. */
const WRITES = HEALTH_FIELDS.map(
  (f) => f.healthKit,
) as import('@kingstinct/react-native-healthkit').QuantityTypeIdentifierWriteable[];

/** Apple only tells an app whether it may write, never whether it may read. Calories are the one that matters. */
const allowed = (HK: Awaited<ReturnType<typeof load>>) =>
  HK.authorizationStatusFor('HKQuantityTypeIdentifierDietaryEnergyConsumed') === HK.AuthorizationStatus.sharingAuthorized;

/**
 * Apple Health on iPhone. A meal is saved as one food entry (a food
 * correlation) holding a sample per nutrient, named after the recipe, so it
 * shows as a single meal in Health and in apps that read it.
 */
export const healthStore: HealthStore = {
  name: 'Apple Health',

  async status() {
    if (inExpoGo()) return 'expo-go';
    try {
      const HK = await load();
      return (await HK.isHealthDataAvailableAsync()) ? 'ready' : 'unavailable';
    } catch {
      return 'unavailable';
    }
  },

  async authorize() {
    const HK = await load();
    await HK.requestAuthorization({ toShare: WRITES });
    return allowed(HK);
  },

  async logMeal(meal: HealthMeal): Promise<LoggedMeal> {
    const HK = await load();
    if (!allowed(HK)) throw new HealthDeniedError('Apple Health');

    const metadata = { HKFoodType: meal.name, HKFoodMeal: meal.kind };
    const samples = HEALTH_FIELDS.map((f) => ({
      startDate: meal.start,
      endDate: meal.end,
      quantityType: f.healthKit as (typeof WRITES)[number],
      quantity: healthFieldValue(meal, f),
      unit: f.unit,
      metadata,
    }))
      // An empty nutrient isn't worth a sample, but the energy always goes in.
      .filter((s) => s.quantity > 0 || s.quantityType === 'HKQuantityTypeIdentifierDietaryEnergyConsumed');
    const saved = await HK.saveCorrelationSample(FOOD, samples, meal.start, meal.end, metadata);
    if (!saved) throw new Error('Apple Health didn’t save the meal. Try again.');
    return {
      records: [
        ...saved.objects.map((o) => ({
          type: 'quantityType' in o ? o.quantityType : o.categoryType,
          id: o.uuid,
        })),
        { type: FOOD, id: saved.uuid },
      ],
    };
  },

  async undo(logged) {
    const HK = await load();
    for (const r of logged.records) {
      await HK.deleteObjects(r.type as Parameters<typeof HK.deleteObjects>[0], {
        uuid: r.id,
      });
    }
  },
};
