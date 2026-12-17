import { MEAL_SLOTS, type MealSlot } from '@homefarer/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ConflictNotes } from '@/components/dietary';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, ErrorText, Loading, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api, type FamilyEvent, type Meal, type OwnEvent } from '@/lib/api';
import { addDays, eventTimeLabel, fromDay, longDay, shortDay, SLOT_LABEL, today, weekDays, weekStart } from '@/lib/dates';
import { keys, useCalendarStatus, useEvents, useIsOnline, useMealPlan, useOwnEvents } from '@/lib/queries';
import { RequireSession } from '@/lib/session';

export default function PlanScreen() {
  return (
    <RequireSession>
      <Plan />
    </RequireSession>
  );
}

type PlanView = 'all' | 'meals' | 'events';
const VIEWS: { key: PlanView; label: string }[] = [
  { key: 'all', label: 'Everything' },
  { key: 'meals', label: 'Meals' },
  { key: 'events', label: 'Events' },
];
/** Remembers the chosen view while the app is open. */
let lastView: PlanView = 'all';

function Plan() {
  const theme = useTheme();
  const [view, setViewState] = useState<PlanView>(lastView);
  const setView = (v: PlanView) => {
    lastView = v;
    setViewState(v);
  };
  const showMeals = view !== 'events';
  const showEvents = view !== 'meals';
  const [start, setStart] = useState(() => weekStart(today()));
  const end = addDays(start, 6);
  const plan = useMealPlan(start, end);
  const events = useEvents(start, end);
  const calendar = useCalendarStatus();
  const own = useOwnEvents(start, end, Boolean(calendar.data?.ownCalendars));
  const days = weekDays(start);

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
        {VIEWS.map((v) => (
          <Chip key={v.key} label={v.label} selected={view === v.key} onPress={() => setView(v.key)} />
        ))}
      </View>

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
