import { searchRecipes, type UpdateMeal } from '@homefarer/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ConflictNotes } from '@/components/dietary';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Loading, Screen, TextField } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api, type Meal, type SwapEffect, type SwapOption } from '@/lib/api';
import { addDays, longDay, SLOT_LABEL, weekStart } from '@/lib/dates';
import { minutesLabel } from '@/lib/format';
import { keys, useIsOnline, useMealPlan, useMealSwaps, useRecipes } from '@/lib/queries';
import { RequireSession } from '@/lib/session';
import { effectLabel, effectLines, groceryLabel, lastHad } from '@/lib/swaps';

export default function SwapScreen() {
  return (
    <RequireSession>
      <SwapMeal />
    </RequireSession>
  );
}

const time = (minutes: number | null) => minutesLabel({ prepMinutes: minutes, cookMinutes: null });
const facts = (o: Pick<SwapOption, 'minutes' | 'lastDay' | 'nextDay'>, day: string) => [time(o.minutes), lastHad(o, day)].filter(Boolean).join(' · ');

/**
 * Swap a planned meal for something else. Each option says why it could work and what it does to the grocery list
 * before you pick it; a tap opens it to show exactly what goes on and comes off, with the button that does it.
 */
function SwapMeal() {
  const { id, day } = useLocalSearchParams<{ id: string; day: string }>();
  const start = weekStart(day);
  const plan = useMealPlan(start, addDays(start, 6));
  const meal = plan.data?.find((m) => m.id === id);
  const swaps = useMealSwaps(id);
  const recipes = useRecipes();
  const qc = useQueryClient();
  const online = useIsOnline();
  const [picked, setPicked] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const swap = useMutation({
    mutationFn: (body: UpdateMeal) => api.updateMeal(id, body),
    onSuccess: (saved: Meal) => {
      // The plan shows the new meal straight away; it and the lists refresh behind.
      qc.setQueryData<Meal[]>(keys.planRange(start, addDays(start, 6)), (old) => old?.map((m) => (m.id === saved.id ? saved : m)));
      leave();
      void qc.invalidateQueries({ queryKey: keys.plan });
      void qc.invalidateQueries({ queryKey: keys.lists });
    },
  });

  if (plan.isPending || swaps.isPending || swap.isSuccess) return <Loading />;
  if (!meal || !swaps.data) {
    return (
      <Screen>
        <ErrorText error={plan.error ?? swaps.error ?? 'This meal is no longer on the plan.'} />
        <Button kind="secondary" title="Go back" onPress={leave} />
      </Screen>
    );
  }

  const { options, bought, current, withoutRecipe } = swaps.data;
  const suggested = options.filter((o) => o.suggested);
  const query = search.trim();
  const found = query
    ? searchRecipes(recipes.data ?? [], query)
        .flatMap((m) => options.find((o) => o.recipeId === m.recipe.id) ?? [])
        .slice(0, 8)
    : [];
  const row = (key: string, title: string, detail: string, effect: SwapEffect, body: UpdateMeal, conflicts: SwapOption['conflicts'] = []) => (
    <OptionRow
      key={key}
      title={title}
      detail={detail}
      effect={effect}
      conflicts={conflicts}
      open={picked === key}
      busy={swap.isPending}
      disabled={!online}
      onPress={() => setPicked(picked === key ? null : key)}
      onSwap={() => swap.mutate(body)}
    />
  );
  const reasons = (o: SwapOption) =>
    [facts(o, meal.day), o.effect.usesBought.length ? `uses ${o.effect.usesBought.length} you bought` : ''].filter(Boolean).join(' · ');
  const recipeRow = (o: SwapOption) => row(o.recipeId, o.title, reasons(o), o.effect, { recipeId: o.recipeId }, o.conflicts);

  return (
    <Screen>
      <Stack.Screen options={{ title: `Swap ${SLOT_LABEL[meal.slot].toLowerCase()}` }} />
      <View style={styles.head}>
        <ThemedText type="small" themeColor="textSecondary">
          {longDay(meal.day)} · {SLOT_LABEL[meal.slot]} · serves {meal.servings}
        </ThemedText>
        <ThemedText type="subtitle">{meal.title}</ThemedText>
        {meal.recipeId ? <ThemedText themeColor="textSecondary">{capital(facts(current, meal.day))}</ThemedText> : null}
        <ConflictNotes conflicts={meal.conflicts ?? []} />
      </View>

      {bought.length > 0 ? (
        <Card style={styles.bought}>
          <ThemedText type="smallBold">This has been shopped for</ThemedText>
          <ThemedText type="small">Already bought: {bought.map(groceryLabel).join(', ')}.</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Options that use it come first, and only what&apos;s missing goes on the list.
          </ThemedText>
        </Card>
      ) : null}

      <View style={styles.options}>
        <ThemedText type="smallBold" themeColor="textSecondary" accessibilityRole="header">
          Swap it for
        </ThemedText>
        {suggested.map(recipeRow)}
        {row('order-in', 'Order in', 'Nothing to shop for', withoutRecipe, { recipeId: null, title: 'Order in' })}
        {suggested.length > 0 ? (
          <ThemedText type="small" themeColor="textSecondary">
            Recipes that clash with someone&apos;s diet aren&apos;t suggested.
          </ThemedText>
        ) : null}
      </View>

      <View style={styles.options}>
        <ThemedText type="smallBold" themeColor="textSecondary" accessibilityRole="header">
          Something else
        </ThemedText>
        <TextField placeholder="Search your recipes, or type a name" value={search} onChangeText={setSearch} />
        {found.map(recipeRow)}
        {query ? row('typed', query, 'Just the name, no recipe', withoutRecipe, { recipeId: null, title: query }) : null}
      </View>

      <ErrorText error={swap.error} />
      <Button kind="secondary" title={`Keep ${meal.title}`} onPress={leave} />
    </Screen>
  );
}

/** One thing to swap to: its name, why it could work, and what it does to the shop. Open, it lists that in full. */
function OptionRow({
  title,
  detail,
  effect,
  conflicts,
  open,
  busy,
  disabled,
  onPress,
  onSwap,
}: {
  title: string;
  detail: string;
  effect: SwapEffect;
  conflicts: SwapOption['conflicts'];
  open: boolean;
  busy: boolean;
  disabled: boolean;
  onPress: () => void;
  onSwap: () => void;
}) {
  const theme = useTheme();
  const label = effectLabel(effect);
  return (
    <View style={[styles.option, { backgroundColor: theme.backgroundElement, borderColor: open ? theme.tint : 'transparent' }]}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${title}. ${detail}. ${label}`}
        style={({ pressed }) => [styles.optionHead, { opacity: pressed ? 0.8 : 1 }]}>
        <View style={styles.flex}>
          <ThemedText type="smallBold" style={styles.optionTitle}>
            {title}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {capital(detail)}
          </ThemedText>
        </View>
        <ThemedText type="smallBold" themeColor="tint">
          {label}
        </ThemedText>
      </Pressable>
      <ConflictNotes conflicts={conflicts} />
      {open ? (
        <View style={styles.effect}>
          {effectLines(effect).map((l) => (
            <ThemedText key={l.label} type="small">
              <ThemedText type="smallBold">{l.label}: </ThemedText>
              {l.text}
            </ThemedText>
          ))}
          <Button title={`Swap to ${title}`} onPress={onSwap} busy={busy} disabled={disabled} />
        </View>
      ) : null}
    </View>
  );
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Back to where the swap was opened from, or the weekly menu when there is nothing to go back to. */
function leave() {
  if (router.canGoBack()) router.back();
  else router.replace('/plan');
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  head: { gap: Spacing.one },
  bought: { gap: Spacing.one },
  options: { gap: Spacing.two },
  option: { borderRadius: 14, borderWidth: 2, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two, gap: Spacing.two },
  optionHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, minHeight: 44 },
  optionTitle: { fontSize: 16, lineHeight: 22 },
  effect: { gap: Spacing.two, paddingBottom: Spacing.one },
});
