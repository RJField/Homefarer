import { DEFAULT_PLAN_VIEW, mealTimesLabel, PLAN_VIEWS, plansDay, type PlanView } from '@homefarer/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { DietNuggetsCard } from '@/components/diet-nuggets-card';
import { ConflictNotes } from '@/components/dietary';
import { mealChoresLabel } from '@/components/meal-chores';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, ErrorText, Loading, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useNow } from '@/hooks/use-now';
import { useTheme } from '@/hooks/use-theme';
import { type FamilyEvent, type Meal, type OwnEvent } from '@/lib/api';
import { addDays, eventTimeLabel, fromDay, longDay, SLOT_LABEL, today, weekDays, weekStart } from '@/lib/dates';
import { useCalendarStatus, useEvents, useMe, useMealPlan, useMealTimes, useOwnEvents } from '@/lib/queries';
import { RequireSession } from '@/lib/session';

export default function PlanScreen() {
  return (
    <RequireSession>
      <Plan />
    </RequireSession>
  );
}

/** Remembers the chosen view while the app is open. Meals and events stay separate: see PLAN_VIEWS. */
let lastView: PlanView = DEFAULT_PLAN_VIEW;

function Plan() {
  const theme = useTheme();
  useNow(); // keeps "Today" on the right day while the tab stays open
  const [view, setViewState] = useState<PlanView>(lastView);
  const setView = (v: PlanView) => {
    lastView = v;
    setViewState(v);
  };
  const showMeals = view === 'meals';
  const showEvents = view === 'events';
  const [start, setStart] = useState(() => weekStart(today()));
  const end = addDays(start, 6);
  const plan = useMealPlan(start, end);
  const events = useEvents(start, end);
  const calendar = useCalendarStatus();
  const own = useOwnEvents(start, end, Boolean(calendar.data?.ownCalendars));
  const times = useMealTimes();
  const household = useMe().data?.households[0];
  // The meal plan shows the days the household plans, and any other day that has a meal on it anyway.
  const days = weekDays(start).filter((d) => !showMeals || plansDay(times, d) || plan.data?.some((m) => m.day === d));
  const fewer = times.days.length < 7 || times.slots.length < 3;

  const label =
    start === weekStart(today())
      ? 'This week'
      : start === addDays(weekStart(today()), 7)
        ? 'Next week'
        : `Week of ${fromDay(start).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`;

  return (
    <Screen>
      <View style={styles.weekBar}>
        <Button kind="secondary" title="‹" onPress={() => setStart(addDays(start, -7))} style={styles.arrow} />
        <ThemedText type="smallBold" style={styles.weekLabel}>
          {label}
        </ThemedText>
        <Button kind="secondary" title="›" onPress={() => setStart(addDays(start, 7))} style={styles.arrow} />
      </View>
      <View style={styles.views} accessibilityRole="tablist">
        {PLAN_VIEWS.map((v) => (
          <Chip key={v.key} label={v.label} selected={view === v.key} onPress={() => setView(v.key)} />
        ))}
      </View>

      {/* Notes on the coming week's food, beside the plan they're about. Only from today on, so this week only. */}
      {showMeals && start === weekStart(today()) ? <DietNuggetsCard household={household} wide={false} /> : null}
      {showMeals && fewer ? (
        <ThemedText type="small" themeColor="textSecondary">
          Planning {mealTimesLabel(times).toLowerCase()}. Change it in{' '}
          <ThemedText type="small" style={{ color: theme.tint }} onPress={() => router.push('/household')} accessibilityRole="link">
            Household
          </ThemedText>
          .
        </ThemedText>
      ) : null}
      {plan.isPending ? <Loading /> : <ErrorText error={plan.error ?? events.error} />}
      {plan.data
        ? days.map((day) => {
            const meals = showMeals ? plan.data.filter((m) => m.day === day) : [];
            const touches = (e: { day: string; endDay: string | null }) => e.day <= day && day <= (e.endDay ?? e.day);
            const happening = showEvents ? (events.data ?? []).filter(touches) : [];
            const mine = showEvents ? (own.data ?? []).filter(touches) : [];
            const heading = day === today() ? `Today, ${longDay(day)}` : longDay(day);
            const empty = meals.length === 0 && happening.length === 0 && mine.length === 0;
            const past = day < today();
            return (
              <Card key={day} style={past ? styles.past : undefined}>
                <ThemedText type="smallBold" style={day === today() ? { color: theme.tint } : undefined}>
                  {heading}
                </ThemedText>
                {empty ? (
                  <ThemedText type="small" themeColor="textSecondary">
                    Nothing planned
                  </ThemedText>
                ) : null}
                {[...happening.map((e) => ({ own: false as const, e })), ...mine.map((e) => ({ own: true as const, e }))]
                  // All-day first, then by start time, family and own events together.
                  .sort((a, b) => (a.e.startTime ?? '').localeCompare(b.e.startTime ?? ''))
                  .map((row) => (row.own ? <OwnRow key={`own-${row.e.id}`} event={row.e} /> : <EventRow key={row.e.id} event={row.e} />))}
                {meals.map((m) => (
                  <MealRow key={m.id} meal={m} />
                ))}
                {past ? null : (
                  <View style={styles.addRow}>
                    {showMeals ? <AddLink label="+ Meal" onPress={() => router.push({ pathname: '/plan/add', params: { day } })} /> : null}
                    {showEvents ? <AddLink label="+ Event" onPress={() => router.push({ pathname: '/events/edit', params: { day } })} /> : null}
                  </View>
                )}
              </Card>
            );
          })
        : null}

      {own.error ? <ErrorText error={own.error} /> : null}

    </Screen>
  );
}

function EventRow({ event }: { event: FamilyEvent }) {
  const theme = useTheme();
  const who = event.visibility === 'private' ? 'only you' : event.visibility === 'members' ? 'picked people' : null;
  const until = event.endDay && event.endDay !== event.day ? eventTimeLabel(event).replace('All day, u', 'U') : null;
  const ends = event.startTime && event.endTime ? `until ${event.endTime}` : null;
  const details = [until ?? ends, event.location, who].filter(Boolean).join(' · ');
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/events/edit', params: { id: event.id } })}
      style={styles.mealRow}
      accessibilityRole="button"
      accessibilityLabel={`${event.title}, open`}>
      <ThemedText type="small" style={[styles.slot, { color: theme.tint }]}>
        {event.startTime ?? 'All day'}
      </ThemedText>
      <View style={styles.flex}>
        <ThemedText>{event.title}</ThemedText>
        {details ? (
          <ThemedText type="small" themeColor="textSecondary">
            {details}
          </ThemedText>
        ) : null}
      </View>
      <ThemedText themeColor="textSecondary">›</ThemedText>
    </Pressable>
  );
}

/** An event from the person's own Google calendar. Only they see it. */
function OwnRow({ event }: { event: OwnEvent }) {
  const until = event.endDay && event.endDay !== event.day ? eventTimeLabel(event).replace('All day, u', 'U') : null;
  const ends = event.startTime && event.endTime ? `until ${event.endTime}` : null;
  const details = [until ?? ends, event.location, 'your calendar'].filter(Boolean).join(' · ');
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/events/edit', params: { own: event.id } })}
      style={styles.mealRow}
      accessibilityRole="button"
      accessibilityLabel={`${event.title}, from your calendar, open`}>
      <ThemedText type="small" themeColor="textSecondary" style={styles.slot}>
        {event.startTime ?? 'All day'}
      </ThemedText>
      <View style={styles.flex}>
        <ThemedText>{event.title}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {details}
        </ThemedText>
      </View>
      <ThemedText themeColor="textSecondary">›</ThemedText>
    </Pressable>
  );
}

/** A planned meal. Tapping it opens the meal, the same way an event opens. */
function MealRow({ meal }: { meal: Meal }) {
  const me = useMe();
  const chores = mealChoresLabel(meal, me.data?.households[0], me.data?.user.id);
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/plan/meal', params: { id: meal.id, day: meal.day } })}
      style={styles.mealRow}
      accessibilityRole="button"
      accessibilityLabel={`${meal.title}, open`}>
      <ThemedText type="small" themeColor="textSecondary" style={styles.slot}>
        {SLOT_LABEL[meal.slot]}
      </ThemedText>
      <View style={styles.flex}>
        <ThemedText>{meal.title}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          Serves {meal.servings}
          {meal.listedAt ? ' · on the grocery list' : ''}
          {meal.shared ? '' : ' · only you'}
        </ThemedText>
        {chores ? (
          <ThemedText type="small" themeColor={meal.cook?.assigneeId === null || meal.cleanUp?.assigneeId === null ? 'secondary' : 'textSecondary'}>
            {chores}
          </ThemedText>
        ) : null}
        <ConflictNotes conflicts={meal.conflicts ?? []} />
      </View>
      <ThemedText themeColor="textSecondary">›</ThemedText>
    </Pressable>
  );
}

function AddLink({ label, onPress }: { label: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={[styles.add, { borderColor: theme.border }]}>
      <ThemedText type="smallBold" style={{ color: theme.tint }}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  views: { flexDirection: 'row', gap: Spacing.two, flexWrap: 'wrap' },
  past: { opacity: 0.65 },
  addRow: { flexDirection: 'row', gap: Spacing.two, flexWrap: 'wrap' },
  add: { borderWidth: 1, borderStyle: 'dashed', borderRadius: 999, paddingVertical: Spacing.one, paddingHorizontal: Spacing.three, minHeight: 36, justifyContent: 'center' },
  weekBar: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  weekLabel: { flex: 1, textAlign: 'center' },
  arrow: { minWidth: 48 },
  mealRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingVertical: Spacing.one },
  slot: { width: 72 },
  flex: { flex: 1 },
});
