import { MEAL_SLOTS, type MealSlot } from '@homefarer/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, ErrorText, Loading, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api, type FamilyEvent, type Meal, type OwnEvent } from '@/lib/api';
import { addDays, eventTimeLabel, fromDay, longDay, shortDay, SLOT_LABEL, today, weekDays, weekStart } from '@/lib/dates';
import { keys, useCalendarStatus, useEvents, useIsOnline, useLists, useMealPlan, useOwnEvents } from '@/lib/queries';
import { RequireSession } from '@/lib/session';

export default function PlanScreen() {
  return (
    <RequireSession>
      <Plan />
    </RequireSession>
  );
}

type PlanView = 'both' | 'meals' | 'events';
const VIEWS: { key: PlanView; label: string }[] = [
  { key: 'both', label: 'Both' },
  { key: 'meals', label: 'Meal plan' },
  { key: 'events', label: 'Events' },
];
/** Remembers the chosen view while the app is open. */
let lastView: PlanView = 'both';

function Plan() {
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
  const [selected, setSelected] = useState<string | null>(null);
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
      {showEvents ? (
        <Button
          kind="secondary"
          title="Add to the family calendar"
          onPress={() => router.push({ pathname: '/events/edit', params: { day: start <= today() && today() <= end ? today() : start } })}
        />
      ) : null}

      {plan.isPending ? <Loading /> : <ErrorText error={plan.error ?? events.error} />}
      {plan.data
        ? days.map((day) => {
            const meals = showMeals ? plan.data.filter((m) => m.day === day) : [];
            const touches = (e: { day: string; endDay: string | null }) => e.day <= day && day <= (e.endDay ?? e.day);
            const happening = showEvents ? (events.data ?? []).filter(touches) : [];
            const mine = showEvents ? (own.data ?? []).filter(touches) : [];
            const heading = day === today() ? `Today, ${longDay(day)}` : longDay(day);
            if (meals.length === 0 && happening.length === 0 && mine.length === 0) {
              return (
                <View key={day} style={styles.emptyDay}>
                  <ThemedText type="small">{heading}</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    Nothing planned
                  </ThemedText>
                </View>
              );
            }
            return (
              <Card key={day}>
                <ThemedText type="smallBold">{heading}</ThemedText>
                {[...happening.map((e) => ({ own: false as const, e })), ...mine.map((e) => ({ own: true as const, e }))]
                  // All-day first, then by start time, family and own events together.
                  .sort((a, b) => (a.e.startTime ?? '').localeCompare(b.e.startTime ?? ''))
                  .map((row) => (row.own ? <OwnRow key={`own-${row.e.id}`} event={row.e} /> : <EventRow key={row.e.id} event={row.e} />))}
                {meals.map((m) => (
                  <MealRow
                    key={m.id}
                    meal={m}
                    days={days}
                    open={selected === m.id}
                    onToggle={() => setSelected(selected === m.id ? null : m.id)}
                  />
                ))}
              </Card>
            );
          })
        : null}

      {own.error ? <ErrorText error={own.error} /> : null}
      {plan.data && showMeals ? <ToGroceries meals={plan.data} from={start} to={end} /> : null}

      {showMeals ? (
        <ThemedText type="small" themeColor="textSecondary" style={styles.hint}>
          Add meals from any recipe&apos;s page.{' '}
          <ThemedText type="small" style={styles.link} onPress={() => router.navigate('/recipes')}>
            Go to recipes ›
          </ThemedText>
        </ThemedText>
      ) : null}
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

function MealRow({ meal, days, open, onToggle }: { meal: Meal; days: string[]; open: boolean; onToggle: () => void }) {
  const qc = useQueryClient();
  const online = useIsOnline();
  const done = () => qc.invalidateQueries({ queryKey: keys.plan });
  const move = useMutation({
    mutationFn: (body: { day?: string; slot?: MealSlot }) => api.updateMeal(meal.id, body),
    onSuccess: done,
  });
  const remove = useMutation({ mutationFn: () => api.removeMeal(meal.id), onSuccess: done });

  return (
    <View style={styles.meal}>
      <Pressable onPress={onToggle} style={styles.mealRow} accessibilityRole="button" accessibilityLabel={`${meal.title}, change`}>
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
        </View>
        <ThemedText themeColor="textSecondary">{open ? '⌃' : '⌄'}</ThemedText>
      </Pressable>
      {open ? (
        <View style={styles.actions}>
          <View style={styles.chips}>
            {days.map((d) => (
              <Chip key={d} label={shortDay(d)} selected={d === meal.day} onPress={() => move.mutate({ day: d })} />
            ))}
          </View>
          <View style={styles.chips}>
            {MEAL_SLOTS.map((s) => (
              <Chip key={s} label={SLOT_LABEL[s]} selected={s === meal.slot} onPress={() => move.mutate({ slot: s })} />
            ))}
          </View>
          <View style={styles.row}>
            {meal.recipeId ? (
              <Link href={{ pathname: '/recipes/[id]', params: { id: meal.recipeId } }} asChild>
                <Button kind="secondary" title="Open recipe" onPress={() => {}} style={styles.flex} />
              </Link>
            ) : null}
            <Button kind="danger" title="Remove" onPress={() => remove.mutate()} busy={remove.isPending} disabled={!online} style={styles.flex} />
          </View>
          <ErrorText error={move.error ?? remove.error} />
        </View>
      ) : null}
    </View>
  );
}

/** Puts every planned meal of the week that isn't on a list yet onto a grocery list. */
function ToGroceries({ meals, from, to }: { meals: Meal[]; from: string; to: string }) {
  const lists = useLists();
  const qc = useQueryClient();
  const online = useIsOnline();
  const [listId, setListId] = useState<string | null>(null);
  const chosen = listId ?? lists.data?.find((l) => l.visibility === 'household')?.id ?? lists.data?.[0]?.id ?? null;
  const waiting = meals.filter((m) => m.recipeId && !m.listedAt).length;
  const add = useMutation({
    mutationFn: () => api.mealPlanToList({ from, to, listId: chosen! }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.plan });
      qc.invalidateQueries({ queryKey: keys.lists });
    },
  });

  if (meals.length === 0) return null;
  if (!lists.data?.length) {
    return (
      <Card>
        <ThemedText type="small" themeColor="textSecondary">
          Create a shopping list to put this week&apos;s ingredients on it.
        </ThemedText>
      </Card>
    );
  }
  return (
    <Card>
      <ThemedText type="smallBold">Groceries for this week</ThemedText>
      {lists.data.length > 1 ? (
        <View style={styles.chips}>
          {lists.data.map((l) => (
            <Chip key={l.id} label={l.name} selected={l.id === chosen} onPress={() => setListId(l.id)} />
          ))}
        </View>
      ) : null}
      {waiting > 0 ? (
        <Button
          title={`Add ${waiting} ${waiting === 1 ? 'meal' : 'meals'} to ${lists.data.find((l) => l.id === chosen)?.name ?? 'the list'}`}
          onPress={() => add.mutate()}
          busy={add.isPending}
          disabled={!chosen || !online}
        />
      ) : (
        <ThemedText type="small" themeColor="textSecondary">
          Every planned recipe this week is on a grocery list.
        </ThemedText>
      )}
      {add.data ? (
        <ThemedText type="small" themeColor="textSecondary">
          Added {add.data.added} {add.data.added === 1 ? 'item' : 'items'}
          {add.data.merged ? `, and topped up ${add.data.merged} already on the list` : ''}.
          {add.data.notShared ? ` ${add.data.notShared} meal's recipe isn't shared with you, so it was left out.` : ''}
        </ThemedText>
      ) : null}
      <ErrorText error={add.error} />
    </Card>
  );
}

const styles = StyleSheet.create({
  views: { flexDirection: 'row', gap: Spacing.two, flexWrap: 'wrap' },
  emptyDay: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: Spacing.three, paddingVertical: Spacing.one },
  weekBar: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  weekLabel: { flex: 1, textAlign: 'center' },
  arrow: { minWidth: 48 },
  meal: { gap: Spacing.two },
  mealRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingVertical: Spacing.one },
  slot: { width: 72 },
  flex: { flex: 1 },
  actions: { gap: Spacing.two, paddingBottom: Spacing.two },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  row: { flexDirection: 'row', gap: Spacing.two },
  hint: { textAlign: 'center' },
  link: { textDecorationLine: 'underline' },
});
