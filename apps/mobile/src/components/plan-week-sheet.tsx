import { defaultSlot, MEAL_SLOTS, plansDay, plansMeal, searchRecipes, type MealSlot } from '@homefarer/shared';
import { useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { KeyboardSpace, useBottomInset } from '@/components/keyboard-space';
import { RecipeCardStencil } from '@/components/recipe-card-stencil';
import { useRemoveMeal } from '@/components/shopped-for';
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

/** Where the next recipe goes: a day and one of its meals. */
type Spot = { day: string; slot: MealSlot };

const minutes = (r: RecipeSummary) => (r.prepMinutes ?? 0) + (r.cookMinutes ?? 0);
const weekday = (day: string) => fromDay(day).toLocaleDateString(undefined, { weekday: 'short' });
const weekdayLong = (day: string) => fromDay(day).toLocaleDateString(undefined, { weekday: 'long' });
const lower = (slot: MealSlot) => SLOT_LABEL[slot].toLowerCase();

/**
 * "Plan menu": fill the next seven days' meals with recipes, one tap each. The days and meals offered are the ones the
 * household plans (Meal settings). Pick a day and a meal (breakfast, lunch or dinner), tap a recipe, and it's planned
 * there, with its groceries on the list. A meal can hold several dishes (a main, a side, a dessert), so focus stays on
 * it. When the household plans more than one meal a day, every tapped recipe pops up a choice of which meal it's for;
 * the All / Lunch / Dinner chips only filter the day's dish list. Next moves on to the next day with a meal still open. The day in focus lists what's already on it, each with an × to take it off again.
 */
export function PlanWeekSheet({
  visible,
  onClose,
  from,
}: {
  visible: boolean;
  onClose: () => void;
  /** The first day to plan: today, or the first day of a later week. The sheet covers the seven days from it. */
  from: string;
}) {
  const theme = useTheme();
  const bottomInset = useBottomInset();
  const qc = useQueryClient();
  const online = useIsOnline();
  const times = useMealTimes();
  const recipes = useRecipes();
  const now = today();
  const to = addDays(from, 6);
  const plan = useMealPlan(from, to);
  const recent = useMealPlan(addDays(now, -28), addDays(now, -1));

  const [picked, setPicked] = useState<Spot | null>(null);
  // Whether the day's dish list shows every meal (All, the default) or only the meal in focus.
  const [showAll, setShowAll] = useState(true);
  // A tapped recipe waits here while you choose which of the day's meals it goes to.
  const [choosing, setChoosing] = useState<RecipeSummary | null>(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [added, setAdded] = useState(0);
  const [changed, setChanged] = useState(false);

  const all = plan.data ?? [];
  const mealsOn = (d: string) => all.filter((m) => m.day === d);
  const has = (spot: Spot) => all.some((m) => m.day === spot.day && m.slot === spot.slot);
  // The household's days, and any other day that has a meal on it anyway.
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i)).filter((d) => plansDay(times, d) || mealsOn(d).length > 0);
  /** A day's meals to offer: the ones the household plans that day, and any other that has something on it. */
  const slotsOn = (d: string) => {
    const offered = MEAL_SLOTS.filter((s) => plansMeal(times, d, s) || mealsOn(d).some((m) => m.slot === s));
    return offered.length ? offered : times.slots;
  };
  const isOpen = (spot: Spot) => plansMeal(times, spot.day, spot.slot) && !has(spot);
  /**
   * The next open spot for `slot` after the day `after`, else an earlier one, else the first open spot of the
   * household's other meals, else none. `taken` counts as filled: the one just planned, before the plan shows it.
   */
  const nextOpen = (slot: MealSlot, after?: string, taken?: Spot): Spot | null => {
    const open = (s: Spot) => isOpen(s) && !(taken && taken.day === s.day && taken.slot === s.slot);
    const d = days.find((x) => (after === undefined || x > after) && open({ day: x, slot })) ?? days.find((x) => open({ day: x, slot }));
    if (d) return { day: d, slot };
    for (const other of times.slots) {
      const o = days.find((x) => open({ day: x, slot: other }));
      if (o) return { day: o, slot: other };
    }
    return null;
  };
  const first = defaultSlot(times);
  // What's picked, while it's still one of the days shown; else the first open dinner (or the household's usual meal).
  const focus: Spot | null =
    picked && days.includes(picked.day) ? picked : nextOpen(first) ?? (days[0] ? { day: days[0], slot: slotsOn(days[0]).includes(first) ? first : slotsOn(days[0])[0]! } : null);
  const focusMeals = focus ? mealsOn(focus.day).filter((m) => showAll || m.slot === focus.slot).sort((a, b) => MEAL_SLOTS.indexOf(a.slot) - MEAL_SLOTS.indexOf(b.slot)) : [];
  const everythingPlanned = days.length > 0 && days.every((d) => times.slots.every((s) => !isOpen({ day: d, slot: s })));
  // Where Next goes: the next day with this meal still open, else another open meal.
  const next = focus ? nextOpen(focus.slot, focus.day, focus) : null;

  // Recipes cooked in the last four weeks, latest first.
  const lately = useMemo(() => {
    const order = [...(recent.data ?? [])].sort((a, b) => b.day.localeCompare(a.day)).map((m) => m.recipeId);
    return order.filter((id, i): id is string => Boolean(id) && order.indexOf(id) === i);
  }, [recent.data]);

  const shown = useMemo(() => {
    const found = searchRecipes(recipes.data ?? [], search).map((m) => m.recipe);
    if (filter === 'lately') return lately.map((id) => found.find((r) => r.id === id)).filter((r): r is RecipeSummary => Boolean(r));
    if (filter === 'quick') return found.filter((r) => minutes(r) > 0 && minutes(r) <= 30);
    if (filter === 'veggie') return found.filter((r) => r.tags.some((t) => /veg/i.test(t)));
    return found;
  }, [recipes.data, search, filter, lately]);

  /** The sheet's own copy of the plan, changed in place so the strip follows each tap straight away. */
  const editPlan = (change: (meals: Meal[]) => Meal[]) => qc.setQueryData<Meal[]>(keys.planRange(from, to), (old) => change(old ?? []));

  async function planRecipe(recipe: RecipeSummary, slot?: MealSlot) {
    if (!focus || busy) return;
    const spot = { day: focus.day, slot: slot ?? focus.slot };
    setChoosing(null);
    setBusy(recipe.id);
    setError(null);
    try {
      const meal = await api.planMeal({ day: spot.day, slot: spot.slot, recipeId: recipe.id, servings: recipe.servings, shared: true });
      editPlan((meals) => [...meals.filter((m) => m.id !== meal.id), meal]);
      setAdded((n) => n + 1);
      setChanged(true);
      // Stay on this day and meal, so a side, salad or dessert can go with it; Next moves on.
      setPicked(spot);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(null);
    }
  }

  // Takes a meal off its day, and its groceries off the list, asking first when it's been shopped for. Focus
  // moves to that meal, so it can be refilled.
  const { remove, removing, error: removeError, sheet } = useRemoveMeal({
    onRemoved: ({ id, day }) => {
      const slot = all.find((m) => m.id === id)?.slot;
      editPlan((meals) => meals.filter((m) => m.id !== id));
      setChanged(true);
      if (slot) setPicked({ day, slot });
    },
  });

  function close() {
    if (changed) {
      void qc.invalidateQueries({ queryKey: keys.plan });
      void qc.invalidateQueries({ queryKey: keys.lists });
    }
    setPicked(null);
    setShowAll(true);
    setChoosing(null);
    setAdded(0);
    setChanged(false);
    setSearch('');
    setError(null);
    onClose();
  }

  const range = days.length ? `${weekday(days[0]!)} ${fromDay(days[0]!).getDate()} – ${weekday(days[days.length - 1]!)} ${fromDay(days[days.length - 1]!).getDate()}` : '';
  const focusSlots = focus ? slotsOn(focus.day) : [];
  // The day has more than one meal: every recipe asks which one it's for, never a guess. The meal chips only filter.
  const asking = focusSlots.length > 1;
  // Next, while asking: the next day with any meal still open, on its first open meal.
  const nextDay = (() => {
    if (!focus) return null;
    const d = days.find((x) => x > focus.day && slotsOn(x).some((s) => isOpen({ day: x, slot: s })));
    return d ? { day: d, slot: slotsOn(d).find((s) => isOpen({ day: d, slot: s }))! } : null;
  })();

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
      <Pressable accessibilityLabel="Close" onPress={close} style={styles.scrim} />
      <KeyboardSpace style={styles.anchor}>
        <View
          accessibilityViewIsModal
          style={[styles.sheet, { backgroundColor: theme.background, borderColor: theme.border, paddingBottom: bottomInset + Spacing.three }]}>
          <View style={styles.head}>
            <View style={styles.flex}>
              <ThemedText style={styles.title} accessibilityRole="header">
                Plan the week
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {range ? `${range} · a tap per dish` : 'A tap per dish'}
              </ThemedText>
            </View>
          </View>

          {plan.isPending ? <Loading /> : null}
          {!plan.isPending && days.length === 0 ? (
            <ThemedText type="small" themeColor="textSecondary">
              The household doesn&apos;t plan meals on these days. Change it in Meal settings.
            </ThemedText>
          ) : null}

          {!plan.isPending && days.length ? (
            <View style={styles.slots} accessibilityRole="tablist">
              {days.map((d) => {
                const on = d === focus?.day;
                const planned = mealsOn(d);
                const dots = slotsOn(d);
                return (
                  <Pressable
                    key={d}
                    onPress={() => {
                      // Keep the meal in focus when the new day has it; else that day's first open meal, else its first.
                      const slot = focus && dots.includes(focus.slot) ? focus.slot : dots.find((s) => isOpen({ day: d, slot: s })) ?? dots[0]!;
                      setPicked({ day: d, slot });
                      setShowAll(true);
                      setChoosing(null);
                    }}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={`${longDay(d)}${planned.length ? `, ${planned.map((m) => `${SLOT_LABEL[m.slot]}: ${m.title}`).join(', ')}` : ', nothing planned'}`}
                    style={[
                      styles.slot,
                      on
                        ? { borderColor: theme.tint, borderWidth: 2, borderStyle: 'solid' }
                        : planned.length
                          ? { borderColor: 'transparent', borderStyle: 'solid', backgroundColor: theme.backgroundElement }
                          : { borderColor: theme.border },
                    ]}>
                    <ThemedText type="smallBold" style={[styles.slotDay, { color: on ? theme.tint : planned.length ? theme.text : theme.textSecondary }]}>
                      {weekday(d)}
                    </ThemedText>
                    <ThemedText style={[styles.slotDate, { color: on ? theme.tint : planned.length ? theme.text : theme.textSecondary }]}>
                      {fromDay(d).getDate()}
                    </ThemedText>
                    {/* One dot per meal the day offers: filled once it has something. */}
                    <View style={styles.dots}>
                      {dots.map((s) => {
                        const full = planned.some((m) => m.slot === s);
                        const current = on && !showAll && focus?.slot === s;
                        return (
                          <View
                            key={s}
                            style={[
                              styles.dot,
                              { borderColor: current || full ? theme.tint : theme.textSecondary },
                              full ? { backgroundColor: theme.tint } : null,
                              current ? styles.dotCurrent : null,
                            ]}
                          />
                        );
                      })}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          ) : null}

          {focus && focusSlots.length > 1 ? (
            <View style={styles.mealChips} accessibilityRole="radiogroup">
              {/* A filter on the day's dish list: All, or one meal's dishes. Where new recipes go is asked on each tap. */}
              <Chip label="All" selected={showAll} onPress={() => setShowAll(true)} />
              {focusSlots.map((s) => (
                <Chip
                  key={s}
                  label={`${SLOT_LABEL[s]}${has({ day: focus.day, slot: s }) ? ' ✓' : ''}`}
                  selected={!showAll && focus.slot === s}
                  onPress={() => {
                    setPicked({ day: focus.day, slot: s });
                    setShowAll(false);
                    setChoosing(null);
                  }}
                />
              ))}
            </View>
          ) : null}

          {focus && asking ? (
            <View style={styles.helpRow}>
              <ThemedText type="small" themeColor="textSecondary" style={styles.flex}>
                Tap a recipe, then choose which meal on{' '}
                <ThemedText type="smallBold" themeColor="tint">
                  {weekdayLong(focus.day)}
                </ThemedText>{' '}
                it&apos;s for.
              </ThemedText>
              {nextDay ? <Button kind="secondary" title={`${weekday(nextDay.day)} ›`} onPress={() => setPicked(nextDay)} style={styles.next} /> : null}
            </View>
          ) : focus ? (
            <View style={styles.helpRow}>
              <ThemedText type="small" themeColor="textSecondary" style={styles.flex}>
                {has(focus) ? (
                  <>
                    Add a side, salad or dessert to{' '}
                    <ThemedText type="smallBold" themeColor="tint">
                      {weekdayLong(focus.day)}&apos;s {lower(focus.slot)}
                    </ThemedText>
                    {next ? ', or go on.' : everythingPlanned ? '. Every meal is planned.' : '.'}
                  </>
                ) : (
                  <>
                    Tap a recipe for{' '}
                    <ThemedText type="smallBold" themeColor="tint">
                      {weekdayLong(focus.day)}&apos;s {lower(focus.slot)}
                    </ThemedText>
                    .
                  </>
                )}
              </ThemedText>
              {next && has(focus) ? (
                <Button
                  kind="secondary"
                  title={`${weekday(next.day)} ${lower(next.slot)} ›`}
                  onPress={() => setPicked(next)}
                  style={styles.next}
                />
              ) : null}
            </View>
          ) : null}

          {focusMeals.length ? (
            <View style={styles.dayMeals}>
              {focusMeals.map((m) => (
                <View key={m.id} style={[styles.dayMeal, { backgroundColor: theme.backgroundElement, opacity: removing === m.id ? 0.6 : 1 }]}>
                  <ThemedText type="small" numberOfLines={1} style={styles.flex}>
                    <ThemedText type="smallBold">{SLOT_LABEL[m.slot]}:</ThemedText> {m.title}
                  </ThemedText>
                  <Pressable
                    onPress={() => remove(m)}
                    disabled={!online || Boolean(busy) || removing !== null}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${m.title} from ${longDay(m.day)}`}
                    style={({ pressed }) => [styles.remove, { opacity: pressed ? 0.6 : 1 }]}>
                    <ThemedText style={[styles.removeText, { color: theme.textSecondary }]}>{removing === m.id ? '…' : '×'}</ThemedText>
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
              <RecipeTile key={r.id} recipe={r} busy={busy === r.id} disabled={!focus || !online || Boolean(busy)} onPress={() => (asking ? setChoosing(r) : planRecipe(r))} />
            ))}
          </ScrollView>

          <ErrorText error={error ?? removeError} />
          <Button title={added ? `Done · ${added} ${added === 1 ? 'dish' : 'dishes'} added` : changed ? 'Done' : 'Close'} kind={changed ? 'primary' : 'secondary'} onPress={close} />

          {/* Inside this sheet, so it opens over it on iPhone too. */}
          {sheet}

          {choosing && focus ? (
            // Which meal the tapped recipe goes to: a pop-up over the sheet, so it's never a guess.
            <View style={styles.popupLayer}>
              <Pressable accessibilityLabel="Cancel" onPress={() => setChoosing(null)} style={styles.popupScrim} />
              <View
                accessibilityViewIsModal
                style={[styles.popup, { backgroundColor: theme.background, borderColor: theme.border }]}>
                <ThemedText type="smallBold" accessibilityRole="header">
                  Add {choosing.title} to {weekdayLong(focus.day)}&apos;s…
                </ThemedText>
                {focusSlots.map((s) => {
                  const there = mealsOn(focus.day).filter((m) => m.slot === s);
                  return (
                    <Pressable
                      key={s}
                      onPress={() => planRecipe(choosing, s)}
                      accessibilityRole="button"
                      accessibilityLabel={`${SLOT_LABEL[s]}${there.length ? `, has ${there.map((m) => m.title).join(', ')}` : ''}`}
                      style={({ pressed }) => [styles.popupOption, { backgroundColor: theme.backgroundElement, opacity: pressed ? 0.8 : 1 }]}>
                      <ThemedText type="smallBold">{SLOT_LABEL[s]}</ThemedText>
                      <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                        {there.length ? `With ${there.map((m) => m.title).join(', ')}` : 'Nothing yet'}
                      </ThemedText>
                    </Pressable>
                  );
                })}
                <Button kind="secondary" title="Cancel" onPress={() => setChoosing(null)} />
              </View>
            </View>
          ) : null}
        </View>
      </KeyboardSpace>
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
  slotDay: { fontSize: 11, lineHeight: 14 },
  slotDate: { fontSize: 15, lineHeight: 19, fontWeight: 700 },
  dots: { flexDirection: 'row', gap: 3, height: 8, alignItems: 'center' },
  dot: { width: 6, height: 6, borderRadius: 3, borderWidth: 1 },
  dotCurrent: { width: 8, height: 8, borderRadius: 4, borderWidth: 2 },
  popupLayer: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, justifyContent: 'center', padding: Spacing.four },
  popupScrim: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(0,0,0,0.5)', borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  popup: { borderWidth: 1, borderRadius: 18, padding: Spacing.three, gap: Spacing.two },
  popupOption: { borderRadius: 12, paddingVertical: Spacing.two, paddingHorizontal: Spacing.three, gap: 2, minHeight: 52, justifyContent: 'center' },
  helpRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  next: { paddingHorizontal: Spacing.three, minHeight: 36 },
  mealChips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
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
