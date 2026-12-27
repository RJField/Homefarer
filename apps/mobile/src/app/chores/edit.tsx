import {
  choreRepeatLabel,
  timeOfDaySchema,
  WEEK_DAY_LABEL,
  WEEK_DAYS,
  weekDayOf,
  type ChoreRepeat,
  type ChoreRepeatUnit,
  type WeekDay,
} from '@homefarer/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, ErrorText, Loading, Screen, TextField } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { api, type Chore } from '@/lib/api';
import { addDays, longDay, today } from '@/lib/dates';
import { togglePerson } from '@/lib/people';
import { keys, useMe } from '@/lib/queries';
import { RequireSession } from '@/lib/session';

/** Sets up a chore, or changes one (`?id=`). For the owner and adults. */
export default function ChoreEditScreen() {
  return (
    <RequireSession>
      <ChoreLoader />
    </RequireSession>
  );
}

function ChoreLoader() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const existing = useQuery({ queryKey: keys.chore(id ?? ''), queryFn: () => api.chore(id!, today()), enabled: Boolean(id) });
  const me = useMe();
  if ((id && existing.isPending) || me.isPending) return <Loading />;
  if (id && !existing.data) {
    return (
      <Screen>
        <ErrorText error={existing.error ?? 'Chore not found'} />
      </Screen>
    );
  }
  return <ChoreForm chore={existing.data} />;
}

type RepeatChoice = 'once' | ChoreRepeatUnit;

const REPEATS: { value: RepeatChoice; label: string }[] = [
  { value: 'once', label: 'Once' },
  { value: 'day', label: 'Daily' },
  { value: 'week', label: 'Weekly' },
  { value: 'month', label: 'Monthly' },
];

const UNIT_WORD: Record<ChoreRepeatUnit, [string, string]> = { day: ['day', 'days'], week: ['week', 'weeks'], month: ['month', 'months'] };

function ChoreForm({ chore }: { chore?: Chore }) {
  const qc = useQueryClient();
  const me = useMe();
  const household = me.data?.households[0];
  const members = household?.members ?? [];
  const pets = household?.pets ?? [];

  const [title, setTitle] = useState(chore?.title ?? '');
  const [notes, setNotes] = useState(chore?.notes ?? '');
  const [startDay, setStartDay] = useState(chore?.startDay ?? today());
  const [atTime, setAtTime] = useState(Boolean(chore?.time));
  const [time, setTime] = useState(chore?.time ?? '19:00');
  const [repeatKind, setRepeatKind] = useState<RepeatChoice>(chore ? (chore.repeat?.unit ?? 'once') : 'week');
  const [every, setEvery] = useState(chore?.repeat?.every ?? 1);
  const [weekDays, setWeekDays] = useState<WeekDay[]>(chore?.repeat?.weekDays ?? [weekDayOf(chore?.startDay ?? today())]);
  const [assigneeIds, setAssigneeIds] = useState<string[]>(chore ? chore.assigneeIds : me.data ? [me.data.user.id] : []);
  const [petId, setPetId] = useState<string | null>(chore?.petId ?? null);

  const repeat: ChoreRepeat | null =
    repeatKind === 'once'
      ? null
      : repeatKind === 'week'
        ? { every, unit: 'week', weekDays: [...weekDays].sort((a, b) => a - b) }
        : { every, unit: repeatKind };
  const problem =
    atTime && !timeOfDaySchema.safeParse(time.trim()).success
      ? 'Write the time as HH:MM, like 19:00'
      : repeatKind === 'week' && weekDays.length === 0
        ? 'Pick at least one day of the week'
        : null;

  const done = () => {
    qc.invalidateQueries({ queryKey: keys.chores });
    router.back();
  };
  const fields = {
    title: title.trim(),
    notes: notes.trim() || null,
    startDay,
    time: atTime ? time.trim() : null,
    repeat,
    assigneeIds,
    petId,
  };
  const save = useMutation({
    mutationFn: () => (chore ? api.updateChore(chore.id, fields) : api.createChore(fields)),
    onSuccess: done,
  });
  const remove = useMutation({ mutationFn: () => api.removeChore(chore!.id), onSuccess: done });

  const toggleDay = (d: WeekDay) => setWeekDays(weekDays.includes(d) ? weekDays.filter((x) => x !== d) : [...weekDays, d]);
  const [one, many] = repeatKind === 'once' ? ['', ''] : UNIT_WORD[repeatKind];

  return (
    <Screen>
      <Stack.Screen options={{ title: chore ? 'Change chore' : 'New chore' }} />
      {!chore && me.data?.ai ? (
        <Card>
          <ThemedText type="smallBold">Got a letter?</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Take a photo of a note from school, the dentist or the landlord. It finds what needs doing and by when, and you
            check it before anything is added.
          </ThemedText>
          <Button kind="secondary" title="From a letter" onPress={() => router.replace('/chores/letter')} />
        </Card>
      ) : null}
      <Card>
        <TextField label="What" value={title} onChangeText={setTitle} placeholder="e.g. Bins out, Clean the gutters, Walk the dog" />
        <TextField label="Notes (optional)" value={notes} onChangeText={setNotes} placeholder="How it's done, where things are" multiline />
        {pets.length ? (
          <>
            <ThemedText type="small" themeColor="textSecondary">
              For a pet?
            </ThemedText>
            <View style={styles.chips}>
              <Chip label="No" selected={petId === null} onPress={() => setPetId(null)} />
              {pets.map((p) => (
                <Chip key={p.id} label={p.name} selected={petId === p.id} onPress={() => setPetId(p.id)} />
              ))}
            </View>
          </>
        ) : null}
      </Card>

      <Card>
        <ThemedText type="smallBold">When</ThemedText>
        <View style={styles.chips}>
          {REPEATS.map((r) => (
            <Chip key={r.value} label={r.label} selected={repeatKind === r.value} onPress={() => setRepeatKind(r.value)} />
          ))}
        </View>
        {repeatKind !== 'once' ? (
          <View style={styles.stepper}>
            <Button kind="secondary" title="−" onPress={() => setEvery(Math.max(1, every - 1))} disabled={every <= 1} style={styles.arrow} />
            <ThemedText style={styles.stepperText}>Every {every === 1 ? one : `${every} ${many}`}</ThemedText>
            <Button kind="secondary" title="+" onPress={() => setEvery(Math.min(366, every + 1))} style={styles.arrow} />
          </View>
        ) : null}
        {repeatKind === 'week' ? (
          <View style={styles.chips}>
            {WEEK_DAYS.map((d) => (
              <Chip key={d} role="checkbox" label={WEEK_DAY_LABEL[d]} selected={weekDays.includes(d)} onPress={() => toggleDay(d)} />
            ))}
          </View>
        ) : null}
        <View style={styles.stepper}>
          <ThemedText type="small" themeColor="textSecondary" style={styles.stepperLabel}>
            {repeatKind === 'once' ? 'On' : 'From'}
          </ThemedText>
          <Button kind="secondary" title="‹" onPress={() => setStartDay(addDays(startDay, -1))} style={styles.arrow} />
          <ThemedText style={styles.stepperText}>{longDay(startDay)}</ThemedText>
          <Button kind="secondary" title="›" onPress={() => setStartDay(addDays(startDay, 1))} style={styles.arrow} />
        </View>
        <View style={styles.chips}>
          <Chip label="Any time that day" selected={!atTime} onPress={() => setAtTime(false)} />
          <Chip label="At a time" selected={atTime} onPress={() => setAtTime(true)} />
        </View>
        {atTime ? (
          <TextField label="Time" value={time} onChangeText={setTime} placeholder="19:00" keyboardType="numbers-and-punctuation" />
        ) : null}
        {repeat ? (
          <ThemedText type="small" themeColor="textSecondary">
            {choreRepeatLabel({ startDay, repeat })}
            {repeatKind === 'month' ? `, on the ${ordinal(Number(startDay.slice(8, 10)))}` : ''}.
          </ThemedText>
        ) : null}
      </Card>

      <Card>
        <ThemedText type="smallBold">{repeat ? 'Who usually does it' : 'Who does it'}</ThemedText>
        <View style={styles.chips}>
          {members.map((m) => (
            <Chip
              key={m.userId}
              role="checkbox"
              label={m.userId === me.data?.user.id ? `${m.name} (me)` : m.name}
              selected={assigneeIds.includes(m.userId)}
              onPress={() => setAssigneeIds(togglePerson(assigneeIds, m.userId))}
            />
          ))}
          <Chip label="Nobody yet" selected={assigneeIds.length === 0} onPress={() => setAssigneeIds([])} />
        </View>
        <ThemedText type="small" themeColor="textSecondary">
          {assigneeIds.length > 1
            ? 'They share it: it shows on each of their Chores tabs and Google calendars, and when one of them ticks it off, it’s done for everyone.'
            : assigneeIds.length === 1
              ? 'It shows on their Chores tab, and in their Google calendar if they connected it. They mark it done there. Pick more people to share it.'
              : 'Anyone at home can pick it up and mark it done.'}
          {repeat ? ' To hand one time to someone else, open that day from the Chores list.' : ''}
        </ThemedText>
      </Card>

      <ErrorText error={problem ?? save.error ?? remove.error} />
      <Button title={chore ? 'Save' : 'Add chore'} onPress={() => save.mutate()} busy={save.isPending} disabled={!title.trim() || problem !== null} />
      {chore ? <Button kind="danger" title="Remove chore" onPress={() => remove.mutate()} busy={remove.isPending} /> : null}
    </Screen>
  );
}

function ordinal(n: number): string {
  const s = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th';
  return `${n}${s}${n > 28 ? ' (or the last day of shorter months)' : ''}`;
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  stepperLabel: { width: 40 },
  stepperText: { flex: 1, textAlign: 'center' },
  arrow: { minWidth: 44 },
});
