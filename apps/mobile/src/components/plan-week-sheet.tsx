import { defaultSlot, searchRecipes } from '@homefarer/shared';
import { useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RecipeCardStencil, RecipeMiniStencil } from '@/components/recipe-card-stencil';
import { ThemedText } from '@/components/themed-text';
import { Button, Chip, ErrorText, Loading, TextField } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api, type Meal, type RecipeSummary } from '@/lib/api';
import { addDays, fromDay, longDay, SLOT_LABEL, today } from '@/lib/dates';
import { minutesLabel } from '@/lib/format';
import { keys, useIsOnline, useMealPlan, useMealTimes, useRecipes } from '@/lib/queries';

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'lately', label: 'Cooked lately' },
  { key: 'quick', label: 'Quick' },
  { key: 'veggie', label: 'Veggie' },
] as const;
type Filter = (typeof FILTERS)[number]['key'];

/** A meal on a day, as the strip and the day's list need it. */
type Planned = Pick<Meal, 'id' | 'slot' | 'title' | 'recipeId'>;

const minutes = (r: RecipeSummary) => (r.prepMinutes ?? 0) + (r.cookMinutes ?? 0);
const weekday = (day: string) => fromDay(day).toLocaleDateString(undefined, { weekday: 'short' });

/**
 * "Plan menu": fill the week's days with recipes, one tap each. A tap puts the recipe on the day in focus, then
 * focus moves to the next day with nothing planned; tapping a day picks where the next one goes. Each meal is
 * planned as it's tapped, in the household's usual meal (dinner, for most), with its groceries on the list.
 * The day in focus lists what's already on it, each with an × to take it off again.
 */
export function PlanWeekSheet({
  visible,
  onClose,
  days,
  meals,
}: {
  visible: boolean;
  onClose: () => void;
  /** The days to fill, in order: the shown week's days from today on that the household plans. */
  days: string[];
  /** What's already planned on a day. */
  meals: (day: string) => Meal[];
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const online = useIsOnline();
  const times = useMealTimes();
  const recipes = useRecipes();
  const now = today();
  const recent = useMealPlan(addDays(now, -28), addDays(now, -1));
  const slot = defaultSlot(times);

  // What was added here, day by day, so the strip shows it straight away.
  const [added, setAdded] = useState<Record<string, Planned[]>>({});
  // Meals taken off here, so they leave the strip before the plan catches up.
  const [removed, setRemoved] = useState<string[]>([]);
  const [target, setTarget] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);

  /** The day's meals: what the plan has, plus what was added here that it hasn't caught up with, less what was removed here. */
  const plannedOn = (d: string): Planned[] => {
    const have: Planned[] = meals(d);
    const fresh = (added[d] ?? []).filter((a) => !have.some((m) => m.id === a.id));
    return [...have, ...fresh].filter((m) => !removed.includes(m.id));
  };
  const isOpen = (d: string) => plannedOn(d).length === 0;
  const recipeById = (id: string | null) => (id ? recipes.data?.find((r) => r.id === id) : undefined);
  /** The first open day from `from` on, else from the start of the week. */
  const nextOpen = (from: string | null) => days.find((d) => (from === null || d >= from) && isOpen(d)) ?? days.find(isOpen) ?? null;
  const focus = target ?? nextOpen(null);
  const count = Object.values(added).reduce((n, t) => n + t.filter((m) => !removed.includes(m.id)).length, 0);
  const changed = count > 0 || removed.length > 0;
  const focusMeals = focus ? plannedOn(focus) : [];

  // Recipes cooked in the last four weeks, latest first.
  const lately = useMemo(() => {
    const order = [...(recent.data ?? [])].sort((a, b) => b.day.localeCompare(a.day)).map((m) => m.recipeId);
    return order.filter((id, i): id is string => Boolean(id) && order.indexOf(id) === i);
  }, [recent.data]);

  const shown = useMemo(() => {
    const all = searchRecipes(recipes.data ?? [], search).map((m) => m.recipe);
    if (filter === 'lately') return lately.map((id) => all.find((r) => r.id === id)).filter((r): r is RecipeSummary => Boolean(r));
    if (filter === 'quick') return all.filter((r) => minutes(r) > 0 && minutes(r) <= 30);
    if (filter === 'veggie') return all.filter((r) => r.tags.some((t) => /veg/i.test(t)));
    return all;
  }, [recipes.data, search, filter, lately]);

  async function plan(recipe: RecipeSummary) {
    if (!focus || busy) return;
    const day = focus;
    setBusy(recipe.id);
    setError(null);
    try {
      const meal = await api.planMeal({ day, slot, recipeId: recipe.id, servings: recipe.servings, shared: true });
      setAdded((a) => ({ ...a, [day]: [...(a[day] ?? []), meal] }));
      // On to the next day with nothing on it, now that this one has something.
      setTarget(days.find((d) => d > day && isOpen(d)) ?? days.find((d) => d !== day && isOpen(d)) ?? null);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(null);
    }
  }

  /** Takes a meal off its day, and its groceries off the list. Focus stays on the day, so it can be refilled. */
  async function remove(meal: Planned) {
    if (busy) return;
    setBusy(meal.id);
    setError(null);
    try {
      await api.removeMeal(meal.id);
      setRemoved((r) => [...r, meal.id]);
      if (focus) setTarget(focus);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(null);
    }
  }

  function close() {
    if (changed) {
      void qc.invalidateQueries({ queryKey: keys.plan });
      void qc.invalidateQueries({ queryKey: keys.lists });
    }
    setAdded({});
    setRemoved([]);
    setTarget(null);
    setSearch('');
    onClose();
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
      <Pressable accessibilityLabel="Close" onPress={close} style={styles.scrim} />
      <View pointerEvents="box-none" style={styles.anchor}>
        <View
          accessibilityViewIsModal
          style={[styles.sheet, { backgroundColor: theme.background, borderColor: theme.border, paddingBottom: insets.bottom + Spacing.three }]}>
          <View style={styles.head}>
            <View style={styles.flex}>
              <ThemedText style={styles.title} accessibilityRole="header">
                Plan the week
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                Fills the days in order, one tap each
              </ThemedText>
            </View>
          </View>

          <View style={styles.slots} accessibilityRole="tablist">
            {days.map((d) => {
              const on = d === focus;
              const planned = plannedOn(d);
              const last = planned[planned.length - 1];
              // A planned day shows its recipe's stencil, shrunk to fit: a name won't fit in a slot this narrow.
              const shownRecipe = last ? recipeById(last.recipeId) : undefined;
              return (
                <Pressable
                  key={d}
                  onPress={() => setTarget(d)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={`${longDay(d)}${planned.length ? `, ${planned.map((m) => m.title).join(', ')}` : ', nothing planned'}`}
                  style={[
                    styles.slot,
                    on
                      ? { borderColor: theme.tint, borderWidth: 2, borderStyle: 'solid' }
                      : planned.length
                        ? { borderColor: 'transparent', borderStyle: 'solid', backgroundColor: theme.backgroundElement }
                        : { borderColor: theme.border },
                  ]}>
                  {shownRecipe ? <RecipeMiniStencil recipeId={shownRecipe.id} ingredients={shownRecipe.ingredients} top={24} /> : null}
                  <ThemedText type="smallBold" style={[styles.slotDay, { color: on ? theme.tint : planned.length ? theme.text : theme.textSecondary }]}>
                    {weekday(d)}
                  </ThemedText>
                  {planned.length > 1 ? (
                    <View style={[styles.count, { backgroundColor: theme.tint }]}>
                      <ThemedText style={[styles.markText, { color: theme.onTint }]}>{planned.length}</ThemedText>
                    </View>
                  ) : null}
                  {planned.length && !shownRecipe ? (
                    <ThemedText style={[styles.check, { color: theme.tint }]}>✓</ThemedText>
                  ) : null}
                  {planned.length ? <View style={styles.motifRoom} /> : (
                    <ThemedText style={[styles.slotMeal, { color: on ? theme.tint : theme.textSecondary }]}>{on ? 'Next' : '·'}</ThemedText>
                  )}
                </Pressable>
              );
            })}
          </View>
          <ThemedText type="small" themeColor="textSecondary">
            {focus ? (
              <>
                Tap a recipe to put it on <ThemedText type="smallBold" themeColor="tint">{fromDay(focus).toLocaleDateString(undefined, { weekday: 'long' })}</ThemedText>. Tap a day to
                choose where it goes.
              </>
            ) : (
              'Every day has a meal. Tap a day to add another to it.'
            )}
          </ThemedText>
          {focusMeals.length ? (
            <View style={styles.dayMeals}>
              {focusMeals.map((m) => (
                <View key={m.id} style={[styles.dayMeal, { backgroundColor: theme.backgroundElement, opacity: busy === m.id ? 0.6 : 1 }]}>
                  <ThemedText type="small" numberOfLines={1} style={styles.flex}>
                    <ThemedText type="smallBold">{SLOT_LABEL[m.slot]}:</ThemedText> {m.title}
                  </ThemedText>
                  <Pressable
                    onPress={() => remove(m)}
                    disabled={!online || Boolean(busy)}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${m.title} from ${focus ? longDay(focus) : 'the plan'}`}
                    style={({ pressed }) => [styles.remove, { opacity: pressed ? 0.6 : 1 }]}>
                    <ThemedText style={[styles.removeText, { color: theme.textSecondary }]}>{busy === m.id ? '…' : '×'}</ThemedText>
                  </Pressable>
                </View>
              ))}
            </View>
          ) : null}

          <TextField placeholder="Search recipes" value={search} onChangeText={setSearch} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters} style={styles.filterRow}>
            {FILTERS.map((f) => (
              <Chip key={f.key} label={f.label} selected={filter === f.key} onPress={() => setFilter(f.key)} />
            ))}
          </ScrollView>

          <ScrollView style={styles.scroll} contentContainerStyle={styles.grid} keyboardShouldPersistTaps="handled">
            {recipes.isPending ? <Loading /> : null}
            {!recipes.isPending && shown.length === 0 ? (
              <ThemedText type="small" themeColor="textSecondary">
                {filter === 'lately' ? 'Nothing cooked from a recipe in the last four weeks.' : 'No recipes match.'}
              </ThemedText>
            ) : null}
            {shown.map((r) => (
              <RecipeTile key={r.id} recipe={r} busy={busy === r.id} disabled={!focus || !online || Boolean(busy)} onPress={() => plan(r)} />
            ))}
          </ScrollView>

          <ErrorText error={error} />
          <Button title={count ? `Done · ${count} ${count === 1 ? 'meal' : 'meals'} added` : 'Close'} kind={count ? 'primary' : 'secondary'} onPress={close} />
        </View>
      </View>
    </Modal>
  );
}

/** A recipe in the grid: its photo, or a stencil of its ingredients when it has none, with a + to plan it. */
function RecipeTile({ recipe, busy, disabled, onPress }: { recipe: RecipeSummary; busy: boolean; disabled: boolean; onPress: () => void }) {
  const theme = useTheme();
  const time = minutesLabel(recipe);
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={`Plan ${recipe.title}`}
      style={({ pressed }) => [styles.tile, { backgroundColor: theme.backgroundElement, opacity: busy ? 0.6 : pressed ? 0.8 : 1 }]}>
      <View style={styles.picture}>
        {recipe.imageUrl ? (
          <Image source={{ uri: recipe.imageUrl }} style={StyleSheet.absoluteFill} contentFit="cover" />
        ) : (
          <RecipeCardStencil recipeId={recipe.id} ingredients={recipe.ingredients} picture />
        )}
        <View style={[styles.plus, { backgroundColor: theme.tint }]}>
          <ThemedText style={[styles.plusText, { color: theme.onTint }]}>{busy ? '…' : '+'}</ThemedText>
        </View>
      </View>
      <View style={styles.tileText}>
        <ThemedText type="smallBold" numberOfLines={2}>
          {recipe.title}
        </ThemedText>
        {time ? (
          <ThemedText type="small" themeColor="textSecondary">
            {time}
          </ThemedText>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scrim: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(0,0,0,0.45)' },
  anchor: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  sheet: {
    width: '100%',
    maxWidth: 560,
    height: '92%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    borderBottomWidth: 0,
    padding: Spacing.three,
    gap: Spacing.three,
  },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.three },
  title: { fontSize: 21, lineHeight: 26, fontWeight: 700 },
  slots: { flexDirection: 'row', gap: Spacing.one },
  slot: { flex: 1, minHeight: 64, borderWidth: 1, borderStyle: 'dashed', borderRadius: 12, alignItems: 'center', justifyContent: 'center', gap: 3, overflow: 'hidden' },
  count: { position: 'absolute', top: 3, right: 3, minWidth: 16, height: 16, borderRadius: 8, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3 },
  check: { fontSize: 18, lineHeight: 22, fontWeight: 700 },
  motifRoom: { height: 28 },
  markText: { fontSize: 10, lineHeight: 13, fontWeight: 700 },
  slotDay: { fontSize: 11, lineHeight: 14 },
  slotMeal: { fontSize: 10, lineHeight: 13, maxWidth: '100%' },
  dayMeals: { gap: Spacing.one },
  dayMeal: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, borderRadius: 10, paddingLeft: Spacing.three, paddingRight: Spacing.one, minHeight: 36 },
  remove: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  removeText: { fontSize: 20, lineHeight: 22, fontWeight: 700 },
  filterRow: { flexGrow: 0 },
  filters: { gap: Spacing.two },
  scroll: { flex: 1 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, paddingBottom: Spacing.two },
  tile: { width: '48.5%', borderRadius: 14, overflow: 'hidden' },
  picture: { height: 64, overflow: 'hidden' },
  plus: { position: 'absolute', top: Spacing.two, right: Spacing.two, width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  plusText: { fontSize: 20, lineHeight: 22, fontWeight: 700 },
  tileText: { padding: Spacing.two, paddingTop: Spacing.two, gap: 2 },
});
