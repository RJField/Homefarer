import { MEAL_SLOTS, needsPrep, plansDay, type MealSlot } from '@homefarer/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { scaledIngredient } from '@/components/cook-mode';
import { ConflictNotes } from '@/components/dietary';
import { MealChoresCard } from '@/components/meal-chores';
import { NutritionCard } from '@/components/nutrition-card';
import { useRemoveMeal } from '@/components/shopped-for';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, ErrorText, Loading, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { api, type Recipe } from '@/lib/api';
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
  // Once the meal is gone, this screen has nothing to show: leave straight away, then refresh behind it.
  // Leaving after the refresh used to flash a "no longer on the plan" page, and if you backed out of
  // that page yourself, the late second back took you past the weekly menu to Home.
  const [gone, setGone] = useState(false);
  const swap = () => router.push({ pathname: '/plan/swap', params: { id, day } });
  const { remove, removing, error: removeError, sheet } = useRemoveMeal({
    onRemoved: () => {
      setGone(true);
      leave();
      void refresh();
    },
    onSwap: swap,
  });

  if (plan.isPending || gone) return <Loading />;
  if (!meal) {
    return (
      <Screen>
        <ErrorText error={plan.error ?? 'This meal is no longer on the plan.'} />
        <Button kind="secondary" title="Go back" onPress={leave} />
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

      <View style={styles.actions}>
        {meal.recipeId ? (
          <Button
            title="Open recipe"
            onPress={() => router.push({ pathname: '/recipes/[id]', params: { id: meal.recipeId! } })}
            style={styles.action}
          />
        ) : null}
        {meal.day >= today() ? <Button kind="secondary" title="Swap it" onPress={swap} style={styles.action} /> : null}
        <Button
          kind="danger"
          title="Take it off the plan"
          onPress={() => remove(meal)}
          busy={removing !== null}
          disabled={!online}
          style={styles.action}
        />
      </View>
      <ErrorText error={removeError} />
      {sheet}

      {recipe.data?.ingredients.length ? <IngredientsCard recipe={recipe.data} servings={meal.servings} /> : null}

      {recipe.data ? (
        <NutritionCard ingredients={recipe.data.ingredients} servings={recipe.data.servings} />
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

      <ErrorText error={move.error} />
    </Screen>
  );
}

/**
 * What goes in it, in amounts for the servings planned. The prep and the steps stay on the recipe, and so do notes
 * such as "finely chopped"; a note on the kind or the size still shows.
 */
function IngredientsCard({ recipe, servings }: { recipe: Recipe; servings: number }) {
  const factor = servings / recipe.servings;
  return (
    <Card>
      <ThemedText type="smallBold" accessibilityRole="header">
        Ingredients
      </ThemedText>
      <View>
        {recipe.ingredients.map((ing, i) => {
          // A group's heading goes above its first ingredient.
          const previous = i > 0 ? recipe.ingredients[i - 1]!.group : null;
          const heading = ing.group && ing.group !== previous ? ing.group : null;
          return (
            <View key={i}>
              {heading ? (
                <ThemedText type="small" themeColor="textSecondary" style={styles.group}>
                  {heading}
                </ThemedText>
              ) : null}
              <ThemedText style={styles.ingredient}>
                {scaledIngredient(ing, factor)}
                {ing.note && !needsPrep(ing) ? <ThemedText themeColor="textSecondary">, {ing.note}</ThemedText> : null}
              </ThemedText>
            </View>
          );
        })}
      </View>
    </Card>
  );
}

/** Back to where the meal was opened from, or the weekly menu when there is nothing to go back to. */
function leave() {
  if (router.canGoBack()) router.back();
  else router.replace('/plan');
}

const styles = StyleSheet.create({
  head: { gap: Spacing.one },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  action: { flexGrow: 1 },
  group: { marginTop: Spacing.two },
  ingredient: { paddingVertical: Spacing.one },
  chips: { gap: Spacing.two, paddingVertical: Spacing.one },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  servings: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  step: { minWidth: 48 },
});
