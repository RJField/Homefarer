import { clampPortions } from '@homefarer/shared';
import { useQueryClient } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Loading, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { longDay, SLOT_LABEL } from '@/lib/dates';
import { healthStore } from '@/lib/health';
import { removeSent, resend, useHealthLog, type RemovedMeal, type SentMeal } from '@/lib/health-log';
import { RequireSession } from '@/lib/session';

export default function HealthLogScreen() {
  return (
    <RequireSession>
      <HealthLog />
    </RequireSession>
  );
}

type Row = { meal: SentMeal | RemovedMeal; removed: boolean };
const SLOT_ORDER = { breakfast: 0, lunch: 1, dinner: 2 } as const;
const servingsText = (p: number) => (p === 1 ? '1 serving' : `${p} servings`);

/**
 * Every meal this phone sent to Apple Health or Health Connect, newest first,
 * so the person can check it: change how many servings they had, remove a
 * meal they didn't eat, or send a removed one again.
 */
function HealthLog() {
  const qc = useQueryClient();
  const log = useHealthLog();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const store = healthStore.name ?? 'Health';

  if (log.isPending) return <Loading />;
  const rows: Row[] = [
    ...Object.values(log.data?.sent ?? {}).map((meal) => ({ meal, removed: false })),
    ...Object.values(log.data?.removed ?? {}).map((meal) => ({ meal, removed: true })),
  ].sort((a, b) => b.meal.day.localeCompare(a.meal.day) || SLOT_ORDER[b.meal.slot] - SLOT_ORDER[a.meal.slot]);
  const days = [...new Set(rows.map((r) => r.meal.day))];

  async function run(mealId: string, act: () => Promise<void>) {
    setBusy(mealId);
    setError(null);
    try {
      await act();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(null);
    }
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: `Sent to ${store}` }} />
      <ThemedText type="small" themeColor="textSecondary">
        What this phone sent to {store}, from the last 30 days. The numbers are estimates from each recipe. Change the servings if
        you had more or less, or remove a meal you didn&apos;t eat: {store} is updated straight away.
      </ThemedText>
      <ErrorText error={error} />
      {rows.length === 0 ? (
        <Card>
          <ThemedText type="small" themeColor="textSecondary">
            Nothing sent yet. Meals go in once their time has passed.
          </ThemedText>
        </Card>
      ) : null}
      {days.map((day) => (
        <View key={day} style={styles.day}>
          <ThemedText type="smallBold">{longDay(day)}</ThemedText>
          {rows
            .filter((r) => r.meal.day === day)
            .map((r) => (
              <LogRow
                key={r.meal.mealId}
                row={r}
                busy={busy === r.meal.mealId}
                disabled={busy !== null}
                onServings={(p) => run(r.meal.mealId, () => resend(qc, r.meal.mealId, p))}
                onRemove={() => run(r.meal.mealId, () => removeSent(qc, r.meal.mealId))}
                onSendAgain={() => run(r.meal.mealId, () => resend(qc, r.meal.mealId, r.meal.portions))}
              />
            ))}
        </View>
      ))}
    </Screen>
  );
}

function LogRow({
  row: { meal, removed },
  busy,
  disabled,
  onServings,
  onRemove,
  onSendAgain,
}: {
  row: Row;
  busy: boolean;
  disabled: boolean;
  onServings: (portions: number) => void;
  onRemove: () => void;
  onSendAgain: () => void;
}) {
  const theme = useTheme();
  const n = meal.nutrients;
  const step = { ...styles.step, backgroundColor: theme.backgroundSelected };
  return (
    <Card style={removed ? styles.removed : undefined}>
      <ThemedText type="smallBold">
        {SLOT_LABEL[meal.slot]} · {meal.title}
      </ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        {removed
          ? `Removed. Not in ${healthStore.name ?? 'Health'}.`
          : `≈${n.kcal} kcal · ${Math.round(n.protein)} g protein · ${Math.round(n.carbs)} g carbs · ${Math.round(n.fat)} g fat`}
      </ThemedText>
      {removed ? (
        <Button kind="secondary" title="Send again" onPress={onSendAgain} busy={busy} disabled={disabled} style={step} />
      ) : (
        <View style={styles.row}>
          <Button
            kind="secondary"
            title="−"
            onPress={() => onServings(clampPortions(meal.portions - 0.5))}
            disabled={disabled || meal.portions <= 0.5}
            style={step}
          />
          <ThemedText type="small" style={styles.count}>
            {busy ? 'Updating…' : servingsText(meal.portions)}
          </ThemedText>
          <Button
            kind="secondary"
            title="+"
            onPress={() => onServings(clampPortions(meal.portions + 0.5))}
            disabled={disabled || meal.portions >= 8}
            style={step}
          />
          <View style={styles.flex} />
          <Button kind="danger" title="Remove" onPress={onRemove} disabled={disabled} style={step} />
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  day: { gap: Spacing.two },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  flex: { flex: 1 },
  step: { minWidth: 48 },
  count: { minWidth: 80, textAlign: 'center' },
  removed: { opacity: 0.7 },
});
