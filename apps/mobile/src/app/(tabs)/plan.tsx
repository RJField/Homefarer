import { MEAL_SLOTS, mealTimesLabel, plansDay, plansMeal, type MealSlot, type MealTimes } from '@homefarer/shared';
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ClearPastMeals } from '@/components/clear-past-meals';
import { DietNuggetsCard } from '@/components/diet-nuggets-card';
import { ConflictNotes } from '@/components/dietary';
import { mealChoresLabel } from '@/components/meal-chores';
import { PlanWeekSheet } from '@/components/plan-week-sheet';
import { useRemoveMeal } from '@/components/shopped-for';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Loading, Screen } from '@/components/ui';
import { daysToShow, WeekBar } from '@/components/week-bar';
import { Spacing } from '@/constants/theme';
import { useNow } from '@/hooks/use-now';
import { useTheme } from '@/hooks/use-theme';
import { type Meal } from '@/lib/api';
import { addDays, fromDay, longDay, shortDay, SLOT_LABEL, today, weekStart } from '@/lib/dates';
import { keys, useIsOnline, useMe, useMealPlan, useMealTimes } from '@/lib/queries';
import { RequireSession } from '@/lib/session';

export default function PlanScreen() {
  return (
    <RequireSession>
      <Plan />
    </RequireSession>
  );
}

/**
 * The week's meals: a strip of the week's days, the picked day's meals in full with what to do about them, and the
 * rest of the week below in a line each. "Food for thought" sits on top, about the days from today on.
 * Family events have their own tab in the Living room.
 */
function Plan() {
  const theme = useTheme();
  useNow(); // keeps "Today" on the right day while the tab stays open
  const [start, setStart] = useState(() => weekStart(today()));
  const [picked, setPicked] = useState<string | null>(null);
  const [planning, setPlanning] = useState(false);
  const end = addDays(start, 6);
  const plan = useMealPlan(start, end);
  const times = useMealTimes();
  const me = useMe();
  const household = me.data?.households[0];
  const myId = me.data?.user.id;
  const now = today();
  const has = (d: string) => Boolean(plan.data?.some((m) => m.day === d));
  // This week starts from today. From then on, the days the household plans and any day with a meal on it
  // anyway; an earlier week shows only the days that had meals.
  const days = daysToShow(start).filter((d) => has(d) || (d >= now && plansDay(times, d)));
  const fewer = times.days.length < 7 || times.slots.length < 3;
  // The day in focus: the one tapped, else today, else the week's first day. A new week starts over.
  const day = picked && days.includes(picked) ? picked : days.includes(now) ? now : days[0];
  const mealsOn = (d: string) => (plan.data ?? []).filter((m) => m.day === d);
  const range = days.length ? `${dayAndDate(days[0]!)} – ${dayAndDate(days[days.length - 1]!)}` : undefined;
  const changeWeek = (s: string) => {
    setStart(s);
    setPicked(null);
  };

  return (
    <Screen>
      {/* Notes on the coming week's food, from today on. It stays put, same note, whichever week is shown. */}
      <DietNuggetsCard household={household} />
      <WeekBar start={start} onChange={changeWeek} range={range} />
      {/* Fills the week's days from today on with recipes, a tap each. A week already gone has nothing left to plan. */}
      {end >= now ? <Button title="Plan menu" onPress={() => setPlanning(true)} /> : null}
      <PlanWeekSheet visible={planning} onClose={() => setPlanning(false)} from={start > now ? start : now} />

      {plan.isPending ? <Loading /> : <ErrorText error={plan.error} />}
      {plan.data && days.length === 0 ? (
        <ThemedText type="small" themeColor="textSecondary">
          No meals were planned that week.
        </ThemedText>
      ) : null}

      {plan.data && day ? (
        <>
          <DayStrip
            days={days}
            day={day}
            onPick={setPicked}
            meals={mealsOn}
            now={now}
            // A short week leaves room in the strip: the first days of next week fill it, faded, and take you there.
            next={Array.from({ length: Math.max(0, 7 - days.length) }, (_, i) => addDays(start, 7 + i))}
            onNext={(d) => {
              setStart(addDays(start, 7));
              setPicked(d);
            }}
          />
          <DayCard day={day} meals={mealsOn(day)} now={now} times={times} household={household} myId={myId} />
          {days.length > 1 ? (
            <View style={styles.rest}>
              <ThemedText type="smallBold" themeColor="textSecondary" accessibilityRole="header">
                Rest of the week
              </ThemedText>
              {days
                .filter((d) => d !== day)
                .map((d) => (
                  <RestRow key={d} day={d} meals={mealsOn(d)} now={now} onPress={() => setPicked(d)} />
                ))}
            </View>
          ) : null}
        </>
      ) : null}

      {/* Groceries still on the list for meals already gone: shows only when there are some. */}
      {start <= weekStart(now) ? <ClearPastMeals /> : null}
      {fewer ? (
        <ThemedText type="small" themeColor="textSecondary">
          Planning {mealTimesLabel(times).toLowerCase()}. Change it in{' '}
          <ThemedText type="small" style={{ color: theme.tint }} onPress={() => router.push('/meal-settings')} accessibilityRole="link">
            Meal settings
          </ThemedText>
          .
        </ThemedText>
      ) : null}
    </Screen>
  );
}

/** A day that has something left to sort: a meal nobody cooks yet, or one that clashes with someone's diet. */
function needsSomething(meals: Meal[]) {
  return meals.some((m) => m.cook?.assigneeIds.length === 0 || (m.conflicts ?? []).length > 0);
}

/** "Fri 18". */
function dayAndDate(day: string) {
  const d = fromDay(day);
  return `${d.toLocaleDateString(undefined, { weekday: 'short' })} ${d.getDate()}`;
}

/**
 * The week's days side by side. A dot under a day: tint when something needs sorting, faint when it's all set.
 * `next` are days of the following week shown faded after them; tapping one moves to that week.
 */
function DayStrip({
  days,
  day,
  onPick,
  meals,
  now,
  next,
  onNext,
}: {
  days: string[];
  day: string;
  onPick: (d: string) => void;
  meals: (d: string) => Meal[];
  now: string;
  next: string[];
  onNext: (d: string) => void;
}) {
  const theme = useTheme();
  return (
    <View style={styles.strip} accessibilityRole="tablist">
      {days.map((d) => {
        const on = d === day;
        const ms = meals(d);
        const needs = needsSomething(ms);
        const date = fromDay(d);
        const color = on ? theme.onTint : theme.text;
        return (
          <Pressable
            key={d}
            onPress={() => onPick(d)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`${d === now ? 'Today, ' : ''}${longDay(d)}${ms.length ? '' : ', nothing planned'}${needs ? ', needs sorting' : ''}`}
            style={({ pressed }) => [
              styles.chip,
              { borderColor: on ? theme.tint : theme.border, backgroundColor: on ? theme.tint : 'transparent', opacity: pressed ? 0.8 : d < now ? 0.65 : 1 },
            ]}>
            <ThemedText type="small" style={[styles.chipDay, { color }]}>
              {date.toLocaleDateString(undefined, { weekday: 'short' })}
            </ThemedText>
            <ThemedText style={[styles.chipDate, { color }]}>{date.getDate()}</ThemedText>
            <View
              style={[
                styles.dot,
                ms.length === 0
                  ? null
                  : { backgroundColor: on ? theme.onTint : needs ? theme.tint : theme.textSecondary, opacity: on || needs ? 1 : 0.5 },
              ]}
            />
          </Pressable>
        );
      })}
      {next.map((d) => {
        const date = fromDay(d);
        return (
          <Pressable
            key={d}
            onPress={() => onNext(d)}
            accessibilityRole="button"
            accessibilityLabel={`${longDay(d)}, next week`}
            accessibilityHint="Shows next week"
            style={({ pressed }) => [styles.chip, styles.nextChip, { borderColor: theme.border, opacity: pressed ? 0.6 : 0.4 }]}>
            <ThemedText type="small" style={styles.chipDay}>
              {date.toLocaleDateString(undefined, { weekday: 'short' })}
            </ThemedText>
            <ThemedText style={styles.chipDate}>{date.getDate()}</ThemedText>
            <View style={styles.dot} />
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * The day in focus, laid out by the meals the household plans (Meal settings): a section for each of breakfast, lunch
 * and dinner, even before anything's planned, plus any other meal that has something on it. A meal can hold several
 * dishes (a main, a side, a dessert), each in full with who cooks, whether it's on the list, any clash, and an × to
 * take it off the plan (and its groceries off the list) without opening its details.
 */
function DayCard({
  day,
  meals,
  now,
  times,
  household,
  myId,
}: {
  day: string;
  meals: Meal[];
  now: string;
  times: MealTimes;
  household: Parameters<typeof mealChoresLabel>[1];
  myId?: string;
}) {
  const theme = useTheme();
  const qc = useQueryClient();
  const online = useIsOnline();
  const past = day < now;
  // The meal leaves the card as soon as the server has removed it; the plan and the grocery list refresh behind it.
  // Waiting on that refresh here kept the meal dimmed with "…" on iPhone, for as long as a refetch hung.
  // A meal that's been shopped for asks first.
  const swap = (m: Pick<Meal, 'id' | 'day'>) => router.push({ pathname: '/plan/swap', params: { id: m.id, day: m.day } });
  const { remove, removing, error: removeError, sheet } = useRemoveMeal({
    onSwap: swap,
    onRemoved: ({ id }) => {
      // Only the plan's day ranges: food for thought sits under the same key, and isn't a list of meals.
      qc.setQueriesData<unknown>({ queryKey: keys.plan }, (old: unknown) => (Array.isArray(old) ? (old as Meal[]).filter((m) => m.id !== id) : old));
      void qc.invalidateQueries({ queryKey: keys.plan });
      void qc.invalidateQueries({ queryKey: keys.lists });
    },
  });
  const slots = MEAL_SLOTS.filter((s) => plansMeal(times, day, s) || meals.some((m) => m.slot === s));
  const whenOf = (slot: MealSlot) => (day === now ? (slot === 'dinner' ? 'Tonight' : 'Today') : shortDay(day));

  return (
    <Card style={[styles.dayCard, past ? styles.past : undefined]}>
      <ErrorText error={removeError} />
      {sheet}
      {slots.length === 0 ? (
        <ThemedText type="small" themeColor="textSecondary">
          Nothing planned.
        </ThemedText>
      ) : null}
      {slots.map((slot) => {
        const dishes = meals.filter((m) => m.slot === slot);
        return (
          <View key={slot} style={styles.slotSection}>
            <View style={styles.mealHead}>
              <ThemedText type="smallBold" style={[styles.eyebrow, styles.flex, { color: theme.tint }]} accessibilityRole="header">
                {`${whenOf(slot)} · ${SLOT_LABEL[slot]}`}
              </ThemedText>
              {past ? null : (
                <Pressable
                  onPress={() => router.push({ pathname: '/plan/add', params: { day, slot } })}
                  accessibilityRole="button"
                  accessibilityLabel={`Add a dish to ${SLOT_LABEL[slot].toLowerCase()}, ${longDay(day)}`}
                  hitSlop={6}
                  style={[styles.add, { borderColor: theme.border }]}>
                  <ThemedText type="smallBold" style={{ color: theme.tint }}>
                    {dishes.length ? '+ Dish' : `+ ${SLOT_LABEL[slot]}`}
                  </ThemedText>
                </Pressable>
              )}
            </View>
            {dishes.length === 0 ? (
              <ThemedText type="small" themeColor="textSecondary">
                Nothing planned yet.
              </ThemedText>
            ) : null}
            {dishes.map((m, i) => {
              const chores = mealChoresLabel(m, household, myId);
              const open = () => router.push({ pathname: '/plan/meal', params: { id: m.id, day: m.day } });
              const openRecipe = () => router.push({ pathname: '/recipes/[id]', params: { id: m.recipeId! } });
              return (
                <View
                  key={m.id}
                  style={[styles.meal, i > 0 ? [styles.nextDish, { borderTopColor: theme.border }] : undefined, removing === m.id ? styles.removing : undefined]}>
                  <View style={styles.mealHead}>
                    {/* The name opens the recipe, what people come here for; a meal without one opens its details. */}
                    <Pressable
                      onPress={m.recipeId ? openRecipe : open}
                      accessibilityRole="button"
                      accessibilityLabel={m.title}
                      accessibilityHint={m.recipeId ? 'Opens the recipe' : 'Opens the meal details'}
                      style={({ pressed }) => [styles.flex, { opacity: pressed ? 0.6 : 1 }]}>
                      <ThemedText type="subtitle" style={styles.mealTitle}>
                        {m.title}
                      </ThemedText>
                    </Pressable>
                    <Pressable
                      onPress={() => remove(m)}
                      disabled={!online || removing !== null}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel={`Remove ${m.title} from ${longDay(day)}`}
                      style={({ pressed }) => [styles.remove, { opacity: pressed ? 0.6 : 1 }]}>
                      <ThemedText style={[styles.removeText, { color: theme.textSecondary }]}>{removing === m.id ? '…' : '×'}</ThemedText>
                    </Pressable>
                  </View>
                  <View style={styles.meta}>
                    <ThemedText type="small" themeColor="textSecondary">
                      Serves {m.servings}
                    </ThemedText>
                    {chores ? (
                      <ThemedText type="small" themeColor={m.cook?.assigneeIds.length === 0 || m.cleanUp?.assigneeIds.length === 0 ? 'tint' : 'textSecondary'}>
                        {chores}
                      </ThemedText>
                    ) : null}
                    <ThemedText type="small" themeColor="textSecondary">
                      {m.listedAt ? '✓ On the grocery list' : 'Not on the grocery list'}
                      {m.shared ? '' : ' · only you'}
                    </ThemedText>
                  </View>
                  <ConflictNotes conflicts={m.conflicts ?? []} />
                  <View style={styles.actions}>
                    {m.recipeId ? (
                      <Button title="Recipe" onPress={openRecipe} style={styles.action} />
                    ) : null}
                    <Button kind="secondary" title={m.cook?.assigneeIds.length === 0 ? 'Who cooks?' : 'Details'} onPress={open} style={styles.action} />
                    {past ? null : <Button kind="secondary" title="Swap" onPress={() => swap(m)} style={styles.action} />}
                  </View>
                </View>
              );
            })}
          </View>
        );
      })}
    </Card>
  );
}

/** One of the other days, in a line: tap it to bring it into focus above. */
function RestRow({ day, meals, now, onPress }: { day: string; meals: Meal[]; now: string; onPress: () => void }) {
  const theme = useTheme();
  const needsCook = meals.some((m) => m.cook?.assigneeIds.length === 0);
  const clash = meals.some((m) => (m.conflicts ?? []).length > 0);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityHint="Shows this day above"
      style={({ pressed }) => [styles.restRow, { backgroundColor: theme.backgroundElement, opacity: pressed ? 0.8 : day < now ? 0.65 : 1 }]}>
      <ThemedText type="smallBold" themeColor="textSecondary" style={styles.restDay}>
        {shortDay(day)}
      </ThemedText>
      <ThemedText style={styles.flex} numberOfLines={1}>
        {meals.length ? meals.map((m) => m.title).join(' · ') : 'Nothing planned'}
      </ThemedText>
      {needsCook ? (
        <ThemedText type="small" themeColor="tint">
          Needs a cook
        </ThemedText>
      ) : clash ? (
        <ThemedText type="small" themeColor="danger">
          Diet clash
        </ThemedText>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  past: { opacity: 0.65 },
  flex: { flex: 1, minWidth: 0 },
  strip: { flexDirection: 'row', gap: Spacing.one },
  chip: { flex: 1, maxWidth: 64, minHeight: 64, borderWidth: 1, borderRadius: 14, alignItems: 'center', justifyContent: 'center', gap: 2 },
  chipDay: { fontSize: 11, lineHeight: 14, fontWeight: 600 },
  chipDate: { fontSize: 17, lineHeight: 22, fontWeight: 700 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  nextChip: { borderStyle: 'dashed' },
  dayCard: { gap: Spacing.four },
  slotSection: { gap: Spacing.two },
  nextDish: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: Spacing.two },
  meal: { gap: Spacing.two },
  mealHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  remove: { width: 28, height: 28, marginRight: -Spacing.one, alignItems: 'center', justifyContent: 'center' },
  removeText: { fontSize: 20, lineHeight: 22, fontWeight: 700 },
  removing: { opacity: 0.5 },
  eyebrow: { fontSize: 12, lineHeight: 16, letterSpacing: 0.4, textTransform: 'uppercase' },
  mealTitle: { fontSize: 22, lineHeight: 28 },
  meta: { flexDirection: 'row', flexWrap: 'wrap', columnGap: Spacing.three, rowGap: Spacing.half },
  actions: { flexDirection: 'row', gap: Spacing.two },
  action: { flex: 1 },
  add: { alignSelf: 'flex-start', borderWidth: 1, borderStyle: 'dashed', borderRadius: 999, paddingVertical: Spacing.one, paddingHorizontal: Spacing.three, minHeight: 36, justifyContent: 'center' },
  rest: { gap: Spacing.two },
  restRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, borderRadius: 14, paddingVertical: Spacing.two, paddingHorizontal: Spacing.three, minHeight: 48 },
  restDay: { width: 72 },
});
