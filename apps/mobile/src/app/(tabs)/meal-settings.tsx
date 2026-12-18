import { router } from 'expo-router';

import { HealthCard } from '@/components/health-card';
import { MealChoresSettingCard } from '@/components/meal-chores';
import { MealTimesCard } from '@/components/meal-times-card';
import { PlanCycleCard } from '@/components/plan-cycle-card';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Loading, Screen } from '@/components/ui';
import { useMe } from '@/lib/queries';
import { RequireSession } from '@/lib/session';

export default function MealSettingsScreen() {
  return (
    <RequireSession>
      <MealSettings />
    </RequireSession>
  );
}

/**
 * The Kitchen's settings tab: how the household plans its meals, all in one place.
 * Which meals and days it plans, when planning starts over, and whether cooking and cleaning up are chores.
 * The owner changes them; everyone sees them. Last, this phone's own setting for sending eaten meals to Health.
 */
function MealSettings() {
  const me = useMe();
  const household = me.data?.households[0];
  if (me.isPending)
    return (
      <Screen>
        <Loading />
      </Screen>
    );
  return (
    <Screen>
      {household ? (
        <>
          <MealTimesCard household={household} />
          <PlanCycleCard household={household} />
          <MealChoresSettingCard household={household} />
          <HealthCard />
        </>
      ) : (
        <Card>
          <ThemedText type="smallBold">Set up your household</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Meal settings belong to a household: which meals it plans, on which days, and who cooks them.
          </ThemedText>
          <Button kind="secondary" title="Set up household" onPress={() => router.push('/household')} />
        </Card>
      )}
    </Screen>
  );
}
