import { MEAL_CLOCK } from '@homefarer/shared';
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { healthStore, type HealthStatus } from '@/lib/health';
import { setSending, useHealthLog } from '@/lib/health-log';

const clock = ([h, m]: [number, number]) =>
  new Date(2000, 0, 1, h, m).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

/**
 * Kitchen settings: send planned meals to this phone's Apple Health or Health
 * Connect once they've been eaten, and the way into the log of what was sent.
 */
export function HealthCard() {
  const qc = useQueryClient();
  const theme = useTheme();
  const store = healthStore.name;
  const log = useHealthLog();
  const [status, setStatus] = useState<HealthStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    void healthStore.status().then(setStatus);
  }, []);

  if (!store) {
    return (
      <Card>
        <ThemedText type="smallBold">Apple Health and Health Connect</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          In the Homefarer app on an iPhone or Android phone, meals you&apos;ve eaten can go to Apple Health or Health Connect, so
          calorie-tracking apps count them.
        </ThemedText>
      </Card>
    );
  }

  const on = log.data?.on ?? false;
  const sent = Object.keys(log.data?.sent ?? {}).length;
  const removed = Object.keys(log.data?.removed ?? {}).length;

  async function toggle(next: boolean) {
    setBusy(true);
    setError(null);
    try {
      await setSending(qc, next);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <ThemedText type="smallBold">{store}</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        Sends each planned meal from a recipe to {store} once its time has passed (breakfast {clock(MEAL_CLOCK.breakfast)}, lunch{' '}
        {clock(MEAL_CLOCK.lunch)}, dinner {clock(MEAL_CLOCK.dinner)}), as one serving with its estimated calories and nutrients.
        Calorie apps that read {store} count it. Check and change what was sent in the log. Only this phone sends, and nothing
        about what you ate goes to the server.
      </ThemedText>
      <View style={styles.row}>
        <ThemedText style={styles.flex}>Send meals to {store}</ThemedText>
        <Switch
          accessibilityLabel={`Send meals to ${store}`}
          value={on}
          disabled={busy || status !== 'ready'}
          onValueChange={(v) => void toggle(v)}
        />
      </View>
      {status === 'expo-go' ? (
        <ThemedText type="small" themeColor="secondary">
          {store} needs the Homefarer app itself. Expo Go can&apos;t reach it.
        </ThemedText>
      ) : status === 'needs-install' ? (
        <ThemedText type="small" themeColor="secondary">
          Install or update Health Connect from the Play Store first.
        </ThemedText>
      ) : status === 'unavailable' ? (
        <ThemedText type="small" themeColor="secondary">
          This device doesn&apos;t have {store}.
        </ThemedText>
      ) : null}
      {log.data?.problem ? (
        <ThemedText type="small" themeColor="secondary">
          {log.data.problem}
        </ThemedText>
      ) : null}
      {sent || removed ? (
        <Button
          kind="secondary"
          title={`Review what was sent (${sent})`}
          onPress={() => router.push('/plan/health-log')}
          style={{ backgroundColor: theme.backgroundSelected }}
        />
      ) : null}
      {healthStore.openSettings ? (
        <Button
          kind="secondary"
          title="Health Connect settings"
          onPress={healthStore.openSettings}
          style={{ backgroundColor: theme.backgroundSelected }}
        />
      ) : null}
      <ErrorText error={error} />
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  flex: { flex: 1 },
});
