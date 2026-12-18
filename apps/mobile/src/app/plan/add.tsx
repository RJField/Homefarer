import { defaultSlot, MEAL_SLOTS, plansDay, searchRecipes, type CreateMeal, type MealSlot } from '@homefarer/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, ErrorText, Loading, Screen, TextField } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api, type RecipeSummary } from '@/lib/api';
import { addDays, longDay, maxDay, shortDay, SLOT_LABEL, today, weekDays, weekStart } from '@/lib/dates';
import { keys, useIsOnline, useMe, useMealTimes, useRecipes } from '@/lib/queries';
import { RequireSession } from '@/lib/session';

export default function AddMealScreen() {
  return (
    <RequireSession>
      <AddMeal />
    </RequireSession>
  );
}

const isSlot = (s: unknown): s is MealSlot => typeof s === 'string' && (MEAL_SLOTS as readonly string[]).includes(s);

/**
 * Put a meal on the plan from the plan itself: pick the day and meal, then a
 * recipe or just a name ("Leftovers"). With a household, it goes on the shared
 * plan, or to the family chat as a suggestion to vote on.
 */
function AddMeal() {
  const params = useLocalSearchParams<{ day?: string; slot?: string }>();
  const me = useMe();
  const recipes = useRecipes();
  const qc = useQueryClient();
  const online = useIsOnline();
  const household = me.data?.households[0];
  const times = useMealTimes();

  // Meals are planned from today on, so a link to an earlier day opens on today.
  const [day, setDay] = useState(() => maxDay(params.day ?? today(), today()));
  const [slot, setSlot] = useState<MealSlot>(isSlot(params.slot) ? params.slot : defaultSlot(times));
  const [search, setSearch] = useState('');
  const [picked, setPicked] = useState<RecipeSummary | null>(null);
  const [name, setName] = useState('');
  const [servings, setServings] = useState(4);

  // Only the days and meals the household plans, plus whatever is picked (a link can open on any).
  const days = weekDays(weekStart(day)).filter((d) => d >= today() && (plansDay(times, d) || d === day));
  const slots = MEAL_SLOTS.filter((s) => times.slots.includes(s) || s === slot);
  const thisWeek = weekStart(day) <= today();
  const meal: CreateMeal = picked
    ? { day, slot, recipeId: picked.id, servings, shared: true, fromPantry: true }
    : { day, slot, title: name.trim(), servings, shared: true };
  const ready = Boolean(picked || name.trim());

  const add = useMutation({
    mutationFn: () => api.planMeal(meal),
    onSuccess: async () => {
      await Promise.all([qc.invalidateQueries({ queryKey: keys.plan }), qc.invalidateQueries({ queryKey: keys.lists })]);
      router.back();
    },
  });
  const suggest = useMutation({
    mutationFn: () => api.suggestMeal(meal),
    onSuccess: ({ chatId }) => router.replace({ pathname: '/chats/[id]', params: { id: chatId } }),
  });

  const matches = searchRecipes(recipes.data ?? [], search).map((m) => m.recipe);

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Add a meal' }} />
      <Card>
        <ThemedText type="smallBold">{longDay(day)}</ThemedText>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {thisWeek ? null : (
            <Chip label="‹" selected={false} accessibilityLabel="Week before" onPress={() => setDay(maxDay(addDays(day, -7), today()))} />
          )}
          {days.map((d) => (
            <Chip key={d} label={shortDay(d)} selected={d === day} onPress={() => setDay(d)} />
          ))}
          <Chip label="›" selected={false} accessibilityLabel="Week after" onPress={() => setDay(addDays(day, 7))} />
        </ScrollView>
        <View style={styles.chipsWrap}>
          {slots.map((s) => (
            <Chip key={s} label={SLOT_LABEL[s]} selected={s === slot} onPress={() => setSlot(s)} />
          ))}
        </View>
      </Card>

      <Card>
        <ThemedText type="smallBold">A recipe</ThemedText>
        <TextField placeholder="Search by name, ingredient or tag" value={search} onChangeText={setSearch} />
        {recipes.isPending ? <Loading /> : null}
        {matches.length === 0 && !recipes.isPending ? (
          <ThemedText type="small" themeColor="textSecondary">
            No recipes match. Type a name below instead.
          </ThemedText>
        ) : null}
        <View>
          {matches.slice(0, 12).map((r) => (
            <RecipeRow
              key={r.id}
              recipe={r}
              selected={picked?.id === r.id}
              onPress={() => {
                setPicked(picked?.id === r.id ? null : r);
                setServings(r.servings);
                setName('');
              }}
            />
          ))}
        </View>
      </Card>

      <Card>
        <ThemedText type="smallBold">Or just a name</ThemedText>
        <TextField
          placeholder="e.g. Leftovers, Pizza night"
          value={name}
          onChangeText={(t) => {
            setName(t);
            if (t.trim()) setPicked(null);
          }}
        />
      </Card>

      <View style={styles.servings}>
        <ThemedText>Serves</ThemedText>
        <Button kind="secondary" title="−" onPress={() => setServings(Math.max(1, servings - 1))} style={styles.step} />
        <ThemedText type="smallBold">{servings}</ThemedText>
        <Button kind="secondary" title="+" onPress={() => setServings(Math.min(100, servings + 1))} style={styles.step} />
      </View>

      <Button
        title={ready ? `Add ${picked?.title ?? name.trim()} · ${shortDay(day)} ${SLOT_LABEL[slot].toLowerCase()}` : 'Pick a recipe or type a name'}
        onPress={() => add.mutate()}
        disabled={!ready || !online}
        busy={add.isPending}
      />
      {household ? (
        <Button kind="secondary" title={`Suggest it in the ${household.name} chat`} onPress={() => suggest.mutate()} disabled={!ready || !online} busy={suggest.isPending} />
      ) : null}
      {household ? (
        <ThemedText type="small" themeColor="textSecondary">
          Adding puts it on {household.name}&apos;s plan{picked ? ' and its ingredients on the grocery list, minus what the pantry has' : ''}. Suggesting lets everyone vote first.
        </ThemedText>
      ) : null}
      <ErrorText error={add.error ?? suggest.error} />
    </Screen>
  );
}

function RecipeRow({ recipe, selected, onPress }: { recipe: RecipeSummary; selected: boolean; onPress: () => void }) {
  const theme = useTheme();
  const minutes = (recipe.prepMinutes ?? 0) + (recipe.cookMinutes ?? 0);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      style={[styles.row, { borderColor: selected ? theme.tint : 'transparent', backgroundColor: selected ? theme.backgroundSelected : 'transparent' }]}>
      <View style={styles.flex}>
        <ThemedText>{recipe.title}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {[minutes ? `${minutes} min` : null, `serves ${recipe.servings}`, recipe.tags.slice(0, 3).join(', ') || null].filter(Boolean).join(' · ')}
        </ThemedText>
      </View>
      {selected ? <ThemedText style={{ color: theme.tint }}>✓</ThemedText> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chips: { gap: Spacing.two, paddingVertical: Spacing.one },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingVertical: Spacing.two, paddingHorizontal: Spacing.two, borderRadius: 12, borderWidth: 2 },
  flex: { flex: 1 },
  servings: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  step: { minWidth: 48 },
});
