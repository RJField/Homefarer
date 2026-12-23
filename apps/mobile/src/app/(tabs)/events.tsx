import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Loading, Screen } from '@/components/ui';
import { daysToShow, WeekBar } from '@/components/week-bar';
import { Spacing } from '@/constants/theme';
import { useNow } from '@/hooks/use-now';
import { useTheme } from '@/hooks/use-theme';
import { type FamilyEvent, type OwnEvent } from '@/lib/api';
import { addDays, eventTimeLabel, longDay, today, weekStart } from '@/lib/dates';
import { helperLabel } from '@/lib/helpers';
import { useCalendarStatus, useEvents, useOwnEvents } from '@/lib/queries';
import { RequireSession } from '@/lib/session';

export default function EventsScreen() {
  return (
    <RequireSession>
      <Events />
    </RequireSession>
  );
}

/**
 * The family calendar, a week at a time, with the person's own Google events beside it when they turned that on.
 * Only days with something on them show, and this week starts from today.
 */
function Events() {
  const theme = useTheme();
  useNow(); // keeps "Today" on the right day while the tab stays open
  const now = today();
  const [start, setStart] = useState(() => weekStart(now));
  const end = addDays(start, 6);
  const events = useEvents(start, end);
  const calendar = useCalendarStatus();
  const own = useOwnEvents(start, end, Boolean(calendar.data?.ownCalendars));

  const touches = (day: string) => (e: { day: string; endDay: string | null }) => e.day <= day && day <= (e.endDay ?? e.day);
  const days = daysToShow(start)
    .map((day) => ({
      day,
      rows: [
        ...(events.data ?? []).filter(touches(day)).map((e) => ({ own: false as const, e })),
        ...(own.data ?? []).filter(touches(day)).map((e) => ({ own: true as const, e })),
      ]
        // All-day first, then by start time, family and own events together.
        .sort((a, b) => (a.e.startTime ?? '').localeCompare(b.e.startTime ?? '')),
    }))
    .filter((d) => d.rows.length > 0);
  // New events start on today, or on the Monday of a week still to come. Weeks gone by can't take new ones.
  const firstDay = start > now ? start : now;
  const canAdd = end >= now;

  return (
    <Screen>
      <WeekBar start={start} onChange={setStart} />
      {canAdd ? <Button title="+ Add an event" onPress={() => router.push({ pathname: '/events/edit', params: { day: firstDay } })} /> : null}
      {events.isPending ? <Loading /> : <ErrorText error={events.error} />}
      {events.data && days.length === 0 ? (
        <ThemedText type="small" themeColor="textSecondary" style={styles.quiet}>
          {canAdd ? 'A quiet week so far.' : 'Nothing was on that week.'}
        </ThemedText>
      ) : null}
      {events.data
        ? days.map(({ day, rows }) => (
            <Card key={day} style={day < now ? styles.past : undefined}>
              <ThemedText type="smallBold" style={day === now ? { color: theme.tint } : undefined}>
                {day === now ? `Today, ${longDay(day)}` : longDay(day)}
              </ThemedText>
              {rows.map((row) => (row.own ? <OwnRow key={`own-${row.e.id}`} event={row.e} /> : <EventRow key={row.e.id} event={row.e} />))}
            </Card>
          ))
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
  const helpers = (event.helpers ?? []).map(helperLabel);
  const details = [until ?? ends, event.location, ...helpers, who].filter(Boolean).join(' · ');
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/events/edit', params: { id: event.id } })}
      style={styles.row}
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
      style={styles.row}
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

const styles = StyleSheet.create({
  past: { opacity: 0.65 },
  quiet: { textAlign: 'center', paddingVertical: Spacing.three },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingVertical: Spacing.one },
  slot: { width: 72 },
  flex: { flex: 1 },
});
