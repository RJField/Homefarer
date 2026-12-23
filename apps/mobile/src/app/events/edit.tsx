import { eventTimesProblem, timeOfDaySchema, type Visibility } from '@homefarer/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AskForHelp, EventHelpers } from '@/components/event-help';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, ErrorText, Loading, Screen, TextField } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { api, type FamilyEvent, type OwnEvent } from '@/lib/api';
import { addDays, longDay, today } from '@/lib/dates';
import { keys, useCalendarStatus, useMe } from '@/lib/queries';
import { RequireSession } from '@/lib/session';

/** Adds an event (`?day=`), or opens a family event (`?id=`) or one from the person's own Google calendar (`?own=`). */
export default function EventScreen() {
  return (
    <RequireSession>
      <EventLoader />
    </RequireSession>
  );
}

function EventLoader() {
  const { id, own, day } = useLocalSearchParams<{ id?: string; own?: string; day?: string }>();
  const existing = useQuery({ queryKey: keys.event(id ?? ''), queryFn: () => api.event(id!), enabled: Boolean(id) });
  const mine = useQuery({ queryKey: keys.ownEvent(own ?? ''), queryFn: () => api.ownEvent(own!), enabled: Boolean(own) });
  const calendar = useCalendarStatus();
  const loading = (id ? existing : own ? mine : calendar).isPending;
  if (loading) return <Loading />;
  if ((id && !existing.data) || (own && !mine.data)) {
    return (
      <Screen>
        <ErrorText error={existing.error ?? mine.error ?? 'Event not found'} />
      </Screen>
    );
  }
  return (
    <EventForm
      event={existing.data}
      own={mine.data}
      ownAvailable={Boolean(calendar.data?.ownCalendars)}
      firstDay={day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : today()}
    />
  );
}

const WHO: { value: Visibility; label: string }[] = [
  { value: 'household', label: 'Everyone at home' },
  { value: 'members', label: 'Picked people' },
  { value: 'private', label: 'Only me' },
];

function DayStepper({ label, day, onChange, min }: { label: string; day: string; onChange: (d: string) => void; min?: string }) {
  return (
    <View style={styles.stepper}>
      <ThemedText type="small" themeColor="textSecondary" style={styles.stepperLabel}>
        {label}
      </ThemedText>
      <Button kind="secondary" title="‹" onPress={() => onChange(addDays(day, -1))} disabled={min !== undefined && day <= min} style={styles.arrow} />
      <ThemedText style={styles.stepperDay}>{longDay(day)}</ThemedText>
      <Button kind="secondary" title="›" onPress={() => onChange(addDays(day, 1))} style={styles.arrow} />
    </View>
  );
}

function EventForm({
  event,
  own,
  ownAvailable,
  firstDay,
}: {
  event?: FamilyEvent;
  own?: OwnEvent;
  ownAvailable: boolean;
  firstDay: string;
}) {
  const qc = useQueryClient();
  const me = useMe();
  const myId = me.data?.user.id;
  const others = me.data?.households[0]?.members.filter((m) => m.userId !== myId) ?? [];
  const hasHousehold = Boolean(me.data?.households.length);
  const existing = event ?? own;
  const [target, setTarget] = useState<'family' | 'own'>(own ? 'own' : 'family');
  const canEdit = existing ? existing.canEdit : true;
  const canManage = own ? false : event ? event.canManage : target === 'family';

  const [title, setTitle] = useState(existing?.title ?? '');
  const [day, setDay] = useState(existing?.day ?? firstDay);
  const [allDay, setAllDay] = useState(existing ? existing.startTime === null : false);
  const [endDay, setEndDay] = useState(existing?.endDay ?? null);
  const [startTime, setStartTime] = useState(existing?.startTime ?? '18:00');
  const [endTime, setEndTime] = useState(existing?.endTime ?? '');
  const [location, setLocation] = useState(existing?.location ?? '');
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [who, setWho] = useState<Visibility>(event?.visibility ?? (hasHousehold ? 'household' : 'private'));
  const [picked, setPicked] = useState<string[]>(event?.sharedWith ?? []);

  const times = {
    day,
    endDay: allDay && endDay && endDay !== day ? endDay : null,
    startTime: allDay ? null : startTime.trim(),
    endTime: allDay || !endTime.trim() ? null : endTime.trim(),
  };
  const badTime =
    (times.startTime !== null && !timeOfDaySchema.safeParse(times.startTime).success) ||
    (times.endTime !== null && !timeOfDaySchema.safeParse(times.endTime).success)
      ? 'Write times as HH:MM, like 17:30'
      : null;
  const problem = badTime ?? eventTimesProblem(times)?.message ?? null;

  const done = () => {
    qc.invalidateQueries({ queryKey: keys.events });
    router.back();
  };
  const fields = {
    title: title.trim(),
    ...times,
    location: location.trim() || null,
    notes: notes.trim() || null,
  };
  const sharing = { visibility: who, sharedWith: who === 'members' ? picked : [] };
  const save = useMutation({
    mutationFn: async () => {
      if (own) await api.updateOwnEvent(own.id, fields);
      else if (event) await api.updateEvent(event.id, canManage ? { ...fields, ...sharing } : fields);
      else if (target === 'own') await api.createOwnEvent(fields);
      else await api.createEvent({ ...fields, ...sharing });
    },
    onSuccess: done,
  });
  const remove = useMutation({ mutationFn: () => (own ? api.removeOwnEvent(own.id) : api.removeEvent(event!.id)), onSuccess: done });
  // Puts a copy on the family calendar, shared with everyone at home; the Google event stays as it is.
  const copy = useMutation({ mutationFn: () => api.createEvent({ ...fields, visibility: 'household', sharedWith: [] }), onSuccess: done });

  return (
    <Screen>
      <Stack.Screen options={{ title: own ? 'Your calendar' : event ? 'Family calendar' : 'Add to the calendar' }} />
      {event?.helpers?.length ? <EventHelpers event={event} /> : null}
      {!existing && ownAvailable ? (
        <View style={styles.chips}>
          <Chip label="Family calendar" selected={target === 'family'} onPress={() => setTarget('family')} />
          <Chip label="My Google calendar" selected={target === 'own'} onPress={() => setTarget('own')} />
        </View>
      ) : null}
      {own ? (
        <ThemedText type="small" themeColor="textSecondary">
          {own.canEdit
            ? 'From your own Google calendar. Only you see it here; changes go straight to Google.'
            : 'From your own Google calendar. Someone else organises it, so change it in Google Calendar.'}
          {own.recurring ? ' This changes only this one time of a repeating event.' : ''}
        </ThemedText>
      ) : null}
      <Card>
        <TextField label="What" value={title} onChangeText={setTitle} placeholder="e.g. Dentist, Gran visits" editable={canEdit} />
        <DayStepper label={allDay && endDay ? 'From' : 'Day'} day={day} onChange={(d) => {
          setDay(d);
          if (endDay && endDay < d) setEndDay(d);
        }} />
        <View style={styles.chips}>
          <Chip label="At a time" selected={!allDay} onPress={() => setAllDay(false)} />
          <Chip label="All day" selected={allDay} onPress={() => setAllDay(true)} />
        </View>
        {allDay ? (
          endDay ? (
            <>
              <DayStepper label="Until" day={endDay} onChange={setEndDay} min={day} />
              <Button kind="secondary" title="Just one day" onPress={() => setEndDay(null)} />
            </>
          ) : (
            <Button kind="secondary" title="Over several days" onPress={() => setEndDay(addDays(day, 1))} />
          )
        ) : (
          <View style={styles.row}>
            <View style={styles.flex}>
              <TextField label="Starts" value={startTime} onChangeText={setStartTime} placeholder="17:30" keyboardType="numbers-and-punctuation" />
            </View>
            <View style={styles.flex}>
              <TextField label="Ends (optional)" value={endTime} onChangeText={setEndTime} placeholder="18:30" keyboardType="numbers-and-punctuation" />
            </View>
          </View>
        )}
        <TextField label="Where (optional)" value={location} onChangeText={setLocation} />
        <TextField label="Notes (optional)" value={notes} onChangeText={setNotes} multiline />
      </Card>

      {canManage ? (
        <Card>
          <ThemedText type="smallBold">Who sees it</ThemedText>
          <View style={styles.chips}>
            {WHO.filter((w) => hasHousehold || w.value === 'private').map((w) => (
              <Chip key={w.value} label={w.label} selected={who === w.value} onPress={() => setWho(w.value)} />
            ))}
          </View>
          {who === 'members' ? (
            <View style={styles.chips}>
              {others.map((m) => (
                <Chip
                  key={m.userId}
                  label={m.name}
                  selected={picked.includes(m.userId)}
                  onPress={() => setPicked(picked.includes(m.userId) ? picked.filter((p) => p !== m.userId) : [...picked, m.userId])}
                />
              ))}
            </View>
          ) : null}
          <ThemedText type="small" themeColor="textSecondary">
            {who === 'private'
              ? 'Only you see it.'
              : who === 'members'
                ? 'Only you and the people you pick see it, here and in their Google calendar. Handy for a surprise.'
                : 'Everyone in the household sees it, and it shows in the Google calendar of anyone who turned that on.'}
          </ThemedText>
        </Card>
      ) : null}

      <ErrorText error={problem ?? save.error ?? remove.error ?? copy.error} />
      <Button title={existing ? 'Save' : 'Add'} onPress={() => save.mutate()} busy={save.isPending} disabled={!canEdit || !title.trim() || problem !== null} />
      {own && hasHousehold ? (
        <Button kind="secondary" title="Copy to the family calendar" onPress={() => copy.mutate()} busy={copy.isPending} disabled={!title.trim() || problem !== null} />
      ) : null}
      {event ? <AskForHelp event={event} /> : null}
      {(event && canManage) || (own && own.canEdit) ? (
        <Button kind="danger" title={own ? 'Delete from Google Calendar' : 'Remove from the calendar'} onPress={() => remove.mutate()} busy={remove.isPending} />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  row: { flexDirection: 'row', gap: Spacing.two },
  flex: { flex: 1 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  stepperLabel: { width: 40 },
  stepperDay: { flex: 1, textAlign: 'center' },
  arrow: { minWidth: 44 },
});
