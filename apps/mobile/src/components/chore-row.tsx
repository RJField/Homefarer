import { CHORE_STATUS_LABEL } from '@homefarer/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { AvatarStack } from '@/components/avatar-stack';
import { ThemedText } from '@/components/themed-text';
import { Button, Card } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api, type ChoreDay, type Household } from '@/lib/api';
import { shortDay } from '@/lib/dates';
import { peopleOn, whoLabel } from '@/lib/people';
import { keys, useMe } from '@/lib/queries';

/**
 * One time a chore comes up: a tick box to mark it done (for whoever may),
 * what and when, and its status. Opens the chore's day for comments and the
 * other statuses.
 */
export function ChoreRow({
  item,
  household,
  showDay,
  showWho,
  missedBefore = 0,
  offerTake,
}: {
  item: ChoreDay;
  household: Household | undefined;
  showDay?: boolean;
  showWho?: boolean;
  /** For a missed chore: how many earlier times were missed too. */
  missedBefore?: number;
  /** Show "I'll do it" when nobody does it yet. */
  offerTake?: boolean;
}) {
  const theme = useTheme();
  const qc = useQueryClient();
  const myId = useMe().data?.user.id;
  const done = item.status === 'done';
  const toggle = useMutation({
    mutationFn: () => api.setChoreStatus(item.choreId, item.day, done ? 'open' : 'done'),
    onSettled: () => qc.invalidateQueries({ queryKey: keys.chores }),
  });
  // "I'll do it" for a chore nobody has, such as cooking a planned meal.
  const take = useMutation({
    // A repeating chore: just this time. Otherwise the chore itself.
    mutationFn: (): Promise<unknown> => (item.repeats ? api.setChoreDayAssignees(item.choreId, item.day, [myId!]) : api.takeChore(item.choreId)),
    onSettled: () => Promise.all([qc.invalidateQueries({ queryKey: keys.chores }), qc.invalidateQueries({ queryKey: keys.plan })]),
  });
  const people = peopleOn(household, item.assigneeIds);
  const nobody = item.assigneeIds.length === 0;
  const mine = myId !== undefined && item.assigneeIds.includes(myId);
  // On Mine, a shared chore says who else is on it: "with Sam".
  const others = whoLabel(household, item.assigneeIds.filter((id) => id !== myId), myId);
  const pet = household?.pets.find((p) => p.id === item.petId);
  const details = [
    showDay ? shortDay(item.day) : null,
    item.time,
    pet ? `for ${pet.name}` : null,
    showWho
      ? (nobody ? 'Nobody yet' : whoLabel(household, item.assigneeIds, myId)) + (item.reassigned ? ' this time' : '')
      : mine && others
        ? `with ${others}${item.reassigned ? ' this time' : ''}`
        : item.reassigned && mine
          ? 'yours this time'
          : null,
    item.comments > 0 ? `${item.comments} ${item.comments === 1 ? 'comment' : 'comments'}` : null,
    missedBefore > 0 ? `also missed ${missedBefore} ${missedBefore === 1 ? 'time' : 'times'} before` : null,
  ].filter(Boolean);
  // Toggling shows straight away; the list catches up when the server answers.
  const shownDone = toggle.isPending ? !done : done;

  return (
    <Card style={styles.row}>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: shownDone, disabled: !item.canSetStatus }}
        accessibilityLabel={`${item.title}, ${shownDone ? 'done' : 'not done'}`}
        disabled={!item.canSetStatus || toggle.isPending}
        onPress={() => toggle.mutate()}
        hitSlop={8}
        style={[
          styles.box,
          { borderColor: item.canSetStatus ? theme.tint : theme.border, backgroundColor: shownDone ? theme.tint : 'transparent' },
        ]}>
        {shownDone ? <ThemedText style={[styles.tick, { color: theme.onTint }]}>✓</ThemedText> : null}
      </Pressable>
      <Link href={{ pathname: '/chores/day', params: { id: item.choreId, day: item.day } }} asChild>
        <Pressable style={styles.main} accessibilityRole="button">
          <View style={styles.text}>
            <ThemedText type="smallBold" style={shownDone ? styles.doneText : undefined}>
              {item.title}
            </ThemedText>
            {details.length ? (
              <ThemedText type="small" themeColor="textSecondary">
                {details.join(' · ')}
              </ThemedText>
            ) : null}
          </View>
          {showWho ? <AvatarStack people={people} size={32} /> : null}
          {offerTake && nobody && item.status !== 'done' ? (
            <Button kind="secondary" title="I'll do it" onPress={() => take.mutate()} busy={take.isPending} />
          ) : null}
          {item.status === 'started' || item.status === 'skipped' ? (
            <ThemedText type="small" style={[styles.status, { color: theme.secondary, borderColor: theme.border }]}>
              {CHORE_STATUS_LABEL[item.status]}
            </ThemedText>
          ) : null}
        </Pressable>
      </Link>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  box: { width: 28, height: 28, borderRadius: 8, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  tick: { fontSize: 16, lineHeight: 20, fontWeight: '700' },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  text: { flex: 1, gap: Spacing.half },
  doneText: { textDecorationLine: 'line-through', opacity: 0.7 },
  status: { borderWidth: 1, borderRadius: 999, paddingHorizontal: Spacing.two, overflow: 'hidden' },
});
