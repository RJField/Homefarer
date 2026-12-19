import { forTripDays } from '@homefarer/shared';
import { useMutation, useQueries, useQueryClient } from '@tanstack/react-query';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, ErrorText, Loading, Screen } from '@/components/ui';
import { visibilityLabel } from '@/components/visibility-label';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api, type Meal } from '@/lib/api';
import { addDays, SLOT_LABEL, shortDay, today } from '@/lib/dates';
import { keys, useIsOnline, useLists, useMe, useMealPlan, useTrips } from '@/lib/queries';
import { RequireSession } from '@/lib/session';

export default function StartShoppingScreen() {
  return (
    <RequireSession>
      <StartShopping />
    </RequireSession>
  );
}

/**
 * Going shopping: pick the lists, choose whether to tell the family, go. Opened from the Pantry's Shop now button,
 * every shared list with something on it is picked to start with; opened for one list, just that one.
 */
function StartShopping() {
  const { list: from } = useLocalSearchParams<{ list?: string }>();
  const me = useMe();
  const lists = useLists();
  const trips = useTrips();
  const online = useIsOnline();
  const theme = useTheme();
  const qc = useQueryClient();
  const household = me.data?.households[0];
  const [picked, setPicked] = useState<string[] | null>(null);
  const [announce, setAnnounce] = useState(true);
  // Which days' meals to shop for: null for all of them.
  const [days, setDays] = useState<string[] | null>(null);
  const first = today();
  const week = Array.from({ length: 7 }, (_, i) => addDays(first, i));
  const plan = useMealPlan(first, week[6]!);
  const start = useMutation({
    mutationFn: api.startTrip,
    onSuccess: (trip) => {
      qc.setQueryData(keys.trip(trip.id), trip);
      qc.invalidateQueries({ queryKey: keys.trips });
      qc.invalidateQueries({ queryKey: keys.chats, exact: true });
      router.replace({ pathname: '/shop/[id]', params: { id: trip.id } });
    },
  });

  // The lists in full once days are picked, to count what's left for those days.
  const full = useQueries({
    queries: (lists.data ?? []).map((l) => l.id).map((id) => ({ queryKey: keys.list(id), queryFn: () => api.list(id), enabled: days !== null })),
  });

  const going = trips.data?.find((t) => t.shopper.userId === me.data?.user.id);
  if (going) return <Redirect href={{ pathname: '/shop/[id]', params: { id: going.id } }} />;
  if (lists.isPending || me.isPending) return <Loading />;

  // The household's own lists and the person's private ones; not ones from another household. Only lists with
  // something left to get: an empty or fully shopped list has nothing to shop for (archived ones never come here).
  const choices = (lists.data ?? []).filter(
    (l) => l.openItems > 0 && (l.householdId === household?.id || (l.householdId === null && l.ownerId === me.data?.user.id)),
  );
  // Start with the list you came from, or else every shared list that has something on it.
  const chosen =
    picked ??
    (from && choices.some((l) => l.id === from)
      ? [from]
      : choices.filter((l) => l.visibility === 'household').map((l) => l.id));
  const toggle = (id: string) => setPicked(chosen.includes(id) ? chosen.filter((p) => p !== id) : [...chosen, id]);
  const items = days
    ? full.filter((q) => q.data && chosen.includes(q.data.id)).reduce((n, q) => n + q.data!.items.filter((i) => !i.checked && forTripDays(i.sources, days)).length, 0)
    : choices.filter((l) => chosen.includes(l.id)).reduce((n, l) => n + l.openItems, 0);
  // Tapping a day while every meal is picked starts from that day alone; untick the last day and it's every meal again.
  const toggleDay = (day: string) => {
    if (!days) return setDays([day]);
    const next = days.includes(day) ? days.filter((d) => d !== day) : [...days, day].sort();
    setDays(next.length ? next : null);
  };

  if (!household) {
    return (
      <Screen>
        <ErrorText error="Set up a household first, on the Household tab." />
      </Screen>
    );
  }

  return (
    <Screen>
      <ThemedText type="subtitle">Which lists are you shopping for?</ThemedText>
      <Card style={styles.items}>
        {choices.length === 0 ? (
          <ThemedText type="small" themeColor="textSecondary">
            Nothing left to get: every list is empty or shopped. Add to a list in the Pantry first.
          </ThemedText>
        ) : null}
        {choices.map((l) => {
          const on = chosen.includes(l.id);
          return (
            <Pressable
              key={l.id}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              onPress={() => toggle(l.id)}
              style={styles.row}>
              <View style={[styles.checkbox, { borderColor: on ? theme.tint : theme.textSecondary }, on && { backgroundColor: theme.tint }]}>
                {on ? <ThemedText style={[styles.tick, { color: theme.onTint }]}>✓</ThemedText> : null}
              </View>
              <View style={styles.flex}>
                <ThemedText>{l.name}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {l.ownerId === me.data?.user.id ? visibilityLabel(l.visibility, household.name) : 'Shared with you'}
                </ThemedText>
              </View>
              <ThemedText type="small" themeColor="textSecondary">
                {l.openItems === 0 ? 'All done' : `${l.openItems} to get`}
              </ThemedText>
            </Pressable>
          );
        })}
      </Card>

      <Card>
        <ThemedText type="smallBold">Which days&apos; meals?</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          Fresh food keeps better bought near the day. Lines for other days&apos; meals stay on the list for next time;
          everything else comes along.
        </ThemedText>
        <View style={styles.chips}>
          <Chip label="All meals" role="checkbox" selected={days === null} onPress={() => setDays(null)} />
          {week.map((d) => (
            <Chip
              key={d}
              role="checkbox"
              label={shortDay(d)}
              selected={days?.includes(d) ?? false}
              accessibilityLabel={`Meals on ${shortDay(d)}`}
              onPress={() => toggleDay(d)}
            />
          ))}
        </View>
        {days ? <PlannedMeals days={days} meals={plan.data ?? []} /> : null}
      </Card>

      <Card>
        <ThemedText type="smallBold">Let the family know</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          A chat with everyone in {household.name} opens either way, and shows what you tick off on shared lists. Your own lists
          stay private.
        </ThemedText>
        <View style={styles.chips}>
          <Chip label="Send a notification" selected={announce} onPress={() => setAnnounce(true)} />
          <Chip label="Just the chat" selected={!announce} onPress={() => setAnnounce(false)} />
        </View>
      </Card>

      <ErrorText error={start.error} />
      <Button
        title={online ? `Start shopping${items ? ` (${items} ${items === 1 ? 'item' : 'items'})` : ''}` : 'Start shopping (needs a connection)'}
        disabled={chosen.length === 0 || !online}
        busy={start.isPending}
        onPress={() => start.mutate({ listIds: chosen, announce, days })}
      />
    </Screen>
  );
}

const SLOTS = ['breakfast', 'lunch', 'dinner'] as const;

/** What's planned on the picked days, so the shopper can see what they're buying for. */
function PlannedMeals({ days, meals }: { days: string[]; meals: Meal[] }) {
  return (
    <View style={styles.meals}>
      {days.map((d) => {
        const those = meals.filter((m) => m.day === d).sort((a, b) => SLOTS.indexOf(a.slot) - SLOTS.indexOf(b.slot));
        return (
          <ThemedText key={d} type="small" themeColor={those.length ? 'text' : 'textSecondary'}>
            <ThemedText type="smallBold">{shortDay(d)}: </ThemedText>
            {those.length ? those.map((m) => (those.length > 1 ? `${SLOT_LABEL[m.slot]} ${m.title}` : m.title)).join(', ') : 'nothing planned'}
          </ThemedText>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  meals: { gap: Spacing.half },
  flex: { flex: 1 },
  items: { gap: 0, paddingVertical: Spacing.one },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingVertical: Spacing.two, minHeight: 44 },
  checkbox: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  tick: { fontSize: 14, lineHeight: 16, fontWeight: 700 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
});
