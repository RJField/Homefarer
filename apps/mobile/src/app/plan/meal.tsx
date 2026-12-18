import { MEAL_SLOTS, plansDay, type MealSlot } from '@homefarer/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, router, Stack, useLocalSearchParams } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';

import { ConflictNotes } from '@/components/dietary';
import { MealChoresCard } from '@/components/meal-chores';
import { NutritionCard } from '@/components/nutrition-card';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, ErrorText, Loading, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { api } from '@/lib/api';
import { addDays, longDay, shortDay, SLOT_LABEL, today, weekDays, weekStart } from '@/lib/dates';
import { keys, useIsOnline, useMealPlan, useMealTimes, useRecipe } from '@/lib/queries';
import { RequireSession } from '@/lib/session';

export default function MealScreen() {
  return (
    <RequireSession>
      <MealDetail />
    </RequireSession>
  );
}

/** One planned meal: when, for how many, and what you can do with it. Opened from the plan, like an event. */
function MealDetail() {
  const { id, day } = useLocalSearchParams<{ id: string; day: string }>();
  const start = weekStart(day);
  const plan = useMealPlan(start, addDays(start, 6));
  const qc = useQueryClient();
  const online = useIsOnline();
  const meal = plan.data?.find((m) => m.id === id);
  const times = useMealTimes();
  const recipe = useRecipe(meal?.recipeId ?? undefined);

  // Removing a meal also takes its ingredients off the grocery list.
  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: keys.plan }), qc.invalidateQueries({ queryKey: keys.lists })]);
  const move = useMutation({
    mutationFn: (body: { day?: string; slot?: MealSlot; servings?: number }) => api.updateMeal(id, body),
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: () => api.removeMeal(id),
    onSuccess: async () => {
      await refresh();
      router.back();
    },
  });

  if (plan.isPending) return <Loading />;
  if (!meal) {
    return (
      <Screen>
        <ErrorText error={plan.error ?? 'This meal is no longer on the plan.'} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: SLOT_LABEL[meal.slot] }} />
      <View style={styles.head}>
        <ThemedText type="subtitle">{meal.title}</ThemedText>
        <ThemedText themeColor="textSecondary">
          {longDay(meal.day)} · {SLOT_LABEL[meal.slot]} · serves {meal.servings}
          {meal.listedAt ? ' · on the grocery list' : ''}
          {meal.shared ? '' : ' · only you'}
        </ThemedText>
        <ConflictNotes conflicts={meal.conflicts ?? []} />
      </View>

      {meal.recipeId ? (
        <Link href={{ pathname: '/recipes/[id]', params: { id: meal.recipeId } }} asChild>
          <Button title="Open recipe" onPress={() => {}} />
        </Link>
      ) : null}

      {recipe.data ? (
        <NutritionCard
          ingredients={recipe.data.ingredients}
          servings={recipe.data.servings}
          log={{ name: meal.title, source: `meal:${meal.id}`, planned: { day: meal.day, slot: meal.slot } }}
        />
      ) : null}

      <MealChoresCard meal={meal} />

      <Card>
        <ThemedText type="smallBold">Move it</ThemedText>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {/* Moves go to today or later, on days the household plans; the meal's own day always shows. */}
          {weekDays(weekStart(meal.day))
            .filter((d) => (d >= today() && plansDay(times, d)) || d === meal.day)
            .map((d) => (
              <Chip key={d} label={shortDay(d)} selected={d === meal.day} onPress={() => move.mutate({ day: d })} />
            ))}
        </ScrollView>
        <View style={styles.wrap}>
          {MEAL_SLOTS.filter((s) => times.slots.includes(s) || s === meal.slot).map((s) => (
            <Chip key={s} label={SLOT_LABEL[s]} selected={s === meal.slot} onPress={() => move.mutate({ slot: s })} />
          ))}
        </View>
        <View style={styles.servings}>
          <ThemedText>Serves</ThemedText>
          <Button kind="secondary" title="−" onPress={() => move.mutate({ servings: Math.max(1, meal.servings - 1) })} style={styles.step} />
          <ThemedText type="smallBold">{meal.servings}</ThemedText>
          <Button kind="secondary" title="+" onPress={() => move.mutate({ servings: Math.min(100, meal.servings + 1) })} style={styles.step} />
        </View>
      </Card>

      <Button kind="danger" title="Take it off the plan" onPress={() => remove.mutate()} busy={remove.isPending} disabled={!online} />
      <ErrorText error={move.error ?? remove.error} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { gap: Spacing.one },
  chips: { gap: Spacing.two, paddingVertical: Spacing.one },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  servings: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  step: { minWidth: 48 },
});
