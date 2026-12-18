import { HEALTH_FIELDS, healthFieldValue, type HealthMeal, type HealthMealKind } from '@homefarer/shared';
import Constants, { ExecutionEnvironment } from 'expo-constants';

import { HealthDeniedError, type HealthStore, type LoggedMeal } from './health-types';

export * from './health-types';

/** Health Connect is a native module: loaded only when needed, and never in Expo Go, which doesn't include it. */
const inExpoGo = () => Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
const load = () => import('react-native-health-connect');

/** Health Connect's meal types (MealType in the library). */
const MEAL_TYPE: Record<HealthMealKind, number> = {
  breakfast: 1,
  lunch: 2,
  dinner: 3,
  snack: 4,
};
const SDK_AVAILABLE = 3;

const WRITE = { accessType: 'write', recordType: 'Nutrition' } as const;
const has = (list: { accessType: string; recordType: string }[]) =>
  list.some((p) => p.accessType === WRITE.accessType && p.recordType === WRITE.recordType);

async function ready() {
  const HC = await load();
  if ((await HC.getSdkStatus()) !== SDK_AVAILABLE) return null;
  return (await HC.initialize()) ? HC : null;
}

/** Health Connect on Android: a meal is one nutrition record, named after the recipe. */
export const healthStore: HealthStore = {
  name: 'Health Connect',

  async status() {
    if (inExpoGo()) return 'expo-go';
    try {
      return (await ready()) ? 'ready' : 'needs-install';
    } catch {
      return 'unavailable';
    }
  },

  async authorize() {
    const HC = await ready();
    if (!HC) return false;
    return has(await HC.getGrantedPermissions()) || has(await HC.requestPermission([WRITE]));
  },

  async logMeal(meal: HealthMeal): Promise<LoggedMeal> {
    const HC = await ready();
    if (!HC) throw new Error('Install or update Health Connect from the Play Store first.');
    if (!has(await HC.getGrantedPermissions())) throw new HealthDeniedError('Health Connect');

    const record: Record<string, unknown> = {
      recordType: 'Nutrition',
      name: meal.name,
      mealType: MEAL_TYPE[meal.kind],
      startTime: meal.start.toISOString(),
      endTime: meal.end.toISOString(),
    };
    for (const f of HEALTH_FIELDS) {
      const value = healthFieldValue(meal, f);
      record[f.healthConnect] =
        f.unit === 'kcal' ? { value, unit: 'kilocalories' } : { value, unit: f.unit === 'mg' ? 'milligrams' : 'grams' };
    }
    const ids = await HC.insertRecords([record as unknown as import('react-native-health-connect').NutritionRecord]);
    return { records: ids.map((id) => ({ type: 'Nutrition', id })) };
  },

  async undo(logged) {
    const HC = await load();
    await HC.deleteRecordsByUuids(
      'Nutrition',
      logged.records.map((r) => r.id),
      [],
    );
  },

  openSettings() {
    void load().then((HC) => HC.openHealthConnectSettings());
  },
};
