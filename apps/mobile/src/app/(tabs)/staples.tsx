import { router } from 'expo-router';

import { StaplesCard } from '@/components/staples-card';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Loading, Screen } from '@/components/ui';
import { settingsKeeper } from '@/lib/onboarding';
import { useMe } from '@/lib/queries';
import { RequireSession } from '@/lib/session';

export default function StaplesScreen() {
  return (
    <RequireSession>
      <Staples />
    </RequireSession>
  );
}

/** The Pantry's Staples tab: what the household always keeps at home. The owner changes them; everyone sees them. */
function Staples() {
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
        <StaplesCard canChange={household.role === 'owner'} keeper={settingsKeeper(household)} language={household.recipeLanguage ?? null} />
      ) : (
        <Card>
          <ThemedText type="smallBold">Set up your household</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Staples belong to a household: the things it always keeps at home, which planned meals leave off the grocery list.
          </ThemedText>
          <Button kind="secondary" title="Set up household" onPress={() => router.push('/household')} />
        </Card>
      )}
    </Screen>
  );
}
