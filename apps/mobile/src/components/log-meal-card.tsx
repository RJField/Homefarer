import {
  clampPortions,
  HEALTH_MEAL_KINDS,
  healthMeal,
  mealDescription,
  mealKindAt,
  plannedMealTime,
  type HealthMealKind,
  type MealSlot,
  type Nutrients,
} from '@homefarer/shared';
import * as Clipboard from 'expo-clipboard';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, ErrorText } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { longDay, today } from '@/lib/dates';
import { healthStore, type HealthStatus } from '@/lib/health';
import { forgetMeal, loggedMeal, rememberMeal, type MealLogEntry } from '@/lib/health-log';

const KIND_LABEL: Record<HealthMealKind, string> = {
  breakfast: 'Breakfast',
  lunch: 'Lunch',
  dinner: 'Dinner',
  snack: 'Snack',
};
const clock = (d: Date) => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const portionLabel = (p: number) => (p === 1 ? '1 serving' : `${p} servings`);

/**
 * Logs a meal someone ate to the phone's health store (Apple Health or Health
 * Connect), from the recipe's nutrition estimate, so calorie-tracking apps
 * that read it count the meal. Oura can't take food from other apps, so the
 * card also gives a line to paste into Oura's Meals. Nothing goes to the
 * server: the phone writes the record and remembers it for undo.
 */
export function LogMealCard({
  name,
  perServing,
  source,
  planned,
  partial,
}: {
  name: string;
  perServing: Nutrients;
  /** What this meal is, for remembering it was logged: a planned meal's id, or a recipe and a day. */
  source: string;
  /** A meal from the plan: logged at its day and usual time, if that has passed. */
  planned?: { day: string; slot: MealSlot };
  /** The estimate couldn't read every ingredient. */
  partial: boolean;
}) {
  const theme = useTheme();
  const store = healthStore.name;
  const [status, setStatus] = useState<HealthStatus | null>(null);
  const [logged, setLogged] = useState<MealLogEntry | null>(null);
  const [portions, setPortions] = useState(1);
  const [kind, setKind] = useState<HealthMealKind>(() => planned?.slot ?? mealKindAt(new Date()));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let live = true;
    void healthStore.status().then((s) => live && setStatus(s));
    void loggedMeal(source).then((e) => live && setLogged(e));
    return () => {
      live = false;
    };
  }, [source]);

  // A planned meal goes in at its usual time once that has passed; before then, or for a recipe, it's now.
  const now = new Date();
  const plannedAt = planned ? plannedMealTime(planned.day, planned.slot) : null;
  const start = plannedAt && plannedAt < now ? plannedAt : now;
  const meal = healthMeal({ name, perServing, portions, kind, start });
  const when =
    plannedAt && plannedAt < now ? `${planned!.day === today() ? 'today' : longDay(planned!.day)} at ${clock(start)}` : 'now';

  async function add() {
    setBusy(true);
    setError(null);
    try {
      const result = await healthStore.logMeal(meal);
      const entry: MealLogEntry = {
        ...result,
        at: new Date().toISOString(),
        eatenAt: meal.start.toISOString(),
        kcal: meal.nutrients.kcal,
        portions: meal.portions,
      };
      await rememberMeal(source, entry);
      setLogged(entry);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  async function undo() {
    if (!logged) return;
    setBusy(true);
    setError(null);
    try {
      await healthStore.undo(logged);
      await forgetMeal(source);
      setLogged(null);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  async function copyForOura() {
    await Clipboard.setStringAsync(mealDescription(meal));
    setCopied(true);
  }

  return (
    <Card>
      <ThemedText type="smallBold" accessibilityRole="header">
        Log what you ate
      </ThemedText>

      {logged ? (
        <View style={styles.block}>
          <ThemedText>
            Added ≈{logged.kcal} kcal ({portionLabel(logged.portions)}) to {store}, eaten {clock(new Date(logged.eatenAt))}.
          </ThemedText>
          <Button
            kind="secondary"
            title="Undo"
            onPress={undo}
            busy={busy}
            style={{ backgroundColor: theme.backgroundSelected }}
          />
        </View>
      ) : (
        <View style={styles.block}>
          <ThemedText type="small" themeColor="textSecondary">
            {store
              ? `Adds this meal to ${store} with its estimated calories and nutrients, so calorie apps that read ${store} count it.`
              : 'In the Homefarer app on an iPhone or Android phone, this adds the meal to Apple Health or Health Connect.'}
            {partial ? ' Some ingredients aren’t in the estimate, so the real numbers are higher.' : ''}
          </ThemedText>

          {planned ? null : (
            <View style={styles.wrap}>
              {HEALTH_MEAL_KINDS.map((k) => (
                <Chip key={k} label={KIND_LABEL[k]} selected={k === kind} onPress={() => setKind(k)} />
              ))}
            </View>
          )}

          <View style={styles.row}>
            <ThemedText style={styles.flex}>Servings eaten</ThemedText>
            <Button
              kind="secondary"
              title="−"
              onPress={() => setPortions((p) => clampPortions(p - 0.5))}
              disabled={portions <= 0.5}
              style={{ ...styles.step, backgroundColor: theme.backgroundSelected }}
            />
            <ThemedText type="smallBold" style={styles.count} accessibilityLabel={`${portions} servings`}>
              {portions}
            </ThemedText>
            <Button
              kind="secondary"
              title="+"
              onPress={() => setPortions((p) => clampPortions(p + 0.5))}
              disabled={portions >= 8}
              style={{ ...styles.step, backgroundColor: theme.backgroundSelected }}
            />
          </View>

          <ThemedText type="small">
            {KIND_LABEL[kind]}, {when}: ≈{meal.nutrients.kcal} kcal · {Math.round(meal.nutrients.protein)} g protein ·{' '}
            {Math.round(meal.nutrients.carbs)} g carbs · {Math.round(meal.nutrients.fat)} g fat
          </ThemedText>

          {store ? (
            <Button title={`Add to ${store}`} onPress={add} busy={busy || status === null} disabled={status !== 'ready'} />
          ) : null}
          {status === 'expo-go' ? (
            <ThemedText type="small" themeColor="secondary">
              {store} needs the Homefarer app itself. Expo Go can&apos;t reach it.
            </ThemedText>
          ) : status === 'needs-install' ? (
            <ThemedText type="small" themeColor="secondary">
              Install or update Health Connect from the Play Store first.
            </ThemedText>
          ) : status === 'unavailable' && store ? (
            <ThemedText type="small" themeColor="secondary">
              This device doesn&apos;t have {store}.
            </ThemedText>
          ) : null}
        </View>
      )}
      <ErrorText error={error} />

      <View style={[styles.block, styles.oura, { borderTopColor: theme.border }]}>
        <ThemedText type="smallBold">Oura</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          Oura doesn&apos;t take meals from other apps, so Homefarer can&apos;t add it there. Copy this line and paste it into
          Meals in the Oura app, which takes a typed description.
        </ThemedText>
        <ThemedText type="small" selectable>
          {mealDescription(meal)}
        </ThemedText>
        <Button
          kind="secondary"
          title={copied ? 'Copied' : 'Copy for Oura'}
          onPress={copyForOura}
          style={{ backgroundColor: theme.backgroundSelected }}
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  block: { gap: Spacing.two },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  flex: { flex: 1 },
  step: { minWidth: 48 },
  count: { minWidth: 28, textAlign: 'center' },
  oura: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: Spacing.two },
});
