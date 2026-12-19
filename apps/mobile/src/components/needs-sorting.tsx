import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Chip, ErrorText } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api, type ChoreDay, type Household } from '@/lib/api';
import { addDays, shortDay } from '@/lib/dates';
import { whoLabel } from '@/lib/people';
import { keys } from '@/lib/queries';

/** Rows shown before the rest fold into "and N more". */
const MAX_ROWS = 5;

type Need = { item: ChoreDay; kind: 'late' | 'free'; more: number };

const open = (d: ChoreDay) => d.status !== 'done' && d.status !== 'skipped';

/**
 * What the Utility room needs sorted: times that went by without being done,
 * and times this week nobody does yet. One row per chore (its earliest such
 * time, with how many more), each with something to do about it right there.
 * A child only sees what they can act on.
 */
export function choreNeeds(days: ChoreDay[], now: string, manages: boolean): Need[] {
  const byChore = (list: ChoreDay[], kind: Need['kind'], pick: 'first' | 'last') => {
    const groups = new Map<string, ChoreDay[]>();
    for (const d of list) groups.set(d.choreId, [...(groups.get(d.choreId) ?? []), d]);
    return [...groups.values()].map((g) => ({ item: pick === 'first' ? g[0]! : g[g.length - 1]!, kind, more: g.length - 1 }));
  };
  // Late: the most recent missed time of each chore.
  const late = byChore(
    days.filter((d) => d.day < now && open(d) && (manages || d.canSetStatus)),
    'late',
    'last',
  );
  const lateChores = new Set(late.map((n) => n.item.choreId));
  // Nobody yet: the next free time of each chore this week.
  const free = byChore(
    days.filter((d) => d.day >= now && d.day <= addDays(now, 6) && d.assigneeIds.length === 0 && open(d) && !lateChores.has(d.choreId)),
    'free',
    'first',
  );
  return [...late, ...free].sort((a, b) => a.item.day.localeCompare(b.item.day));
}

/** The call to action at the top of the Utility room. Hidden when there's nothing to sort. */
export function NeedsSorting({ needs, household, myId }: { needs: Need[]; household: Household; myId: string }) {
  const theme = useTheme();
  if (needs.length === 0) return null;
  const extra = needs.slice(MAX_ROWS);
  const late = needs.filter((n) => n.kind === 'late').length;
  const free = needs.length - late;
  return (
    <View style={[styles.card, { backgroundColor: theme.backgroundSelected }]}>
      <View style={styles.text}>
        <ThemedText style={styles.h2} accessibilityRole="header">
          Needs sorting
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {[late ? `${late} late` : null, free ? `${free} with nobody this week` : null].filter(Boolean).join(' · ')}
        </ThemedText>
      </View>
      {needs.slice(0, MAX_ROWS).map((n) => (
        <NeedRow key={`${n.item.choreId}/${n.item.day}`} need={n} household={household} myId={myId} />
      ))}
      {extra.length ? (
        <ThemedText type="small" themeColor="textSecondary">
          And {extra.length} more: {extra.map((n) => n.item.title).join(', ')}.
        </ThemedText>
      ) : null}
    </View>
  );
}

function NeedRow({ need, household, myId }: { need: Need; household: Household; myId: string }) {
  const qc = useQueryClient();
  const { item, kind, more } = need;
  const manages = household.role !== 'child';
  const [picking, setPicking] = useState(false);

  const pet = household.pets.find((p) => p.id === item.petId);

  const settle = () => Promise.all([qc.invalidateQueries({ queryKey: keys.chores }), qc.invalidateQueries({ queryKey: keys.plan })]);
  // Who does it: just this time for a repeating chore, the chore itself otherwise (one-offs and meal slots).
  const assign = useMutation({
    mutationFn: (userId: string): Promise<unknown> =>
      item.repeats
        ? api.setChoreDayAssignees(item.choreId, item.day, [userId])
        : userId === myId && !manages
          ? api.takeChore(item.choreId)
          : api.updateChore(item.choreId, { assigneeIds: [userId] }),
    onSuccess: () => setPicking(false),
    onSettled: settle,
  });
  const done = useMutation({ mutationFn: () => api.setChoreStatus(item.choreId, item.day, 'done'), onSettled: settle });

  const day = shortDay(item.day);
  const when = kind === 'late' ? `Missed ${day === 'Yesterday' ? 'yesterday' : day}` : day;
  const whose =
    item.assigneeIds.length === 0
      ? 'nobody picked'
      : item.assigneeIds.length === 1 && item.assigneeIds[0] === myId
        ? 'yours'
        : whoLabel(household, item.assigneeIds, myId);
  const who = kind === 'late' ? whose : null;
  const extra =
    more > 0 ? (kind === 'late' ? `missed ${more} more ${more === 1 ? 'time' : 'times'} before` : `${more} more ${more === 1 ? 'time' : 'times'} this week`) : null;
  const detail = [when, item.time, pet ? `for ${pet.name}` : null, who, extra].filter(Boolean).join(' · ');

  return (
    <View style={styles.block}>
      <View style={styles.row}>
        <Link href={{ pathname: '/chores/day', params: { id: item.choreId, day: item.day } }} asChild>
          <Pressable accessibilityRole="link" style={styles.text}>
            <ThemedText type="smallBold" numberOfLines={2}>
              {item.title}
            </ThemedText>
            <ThemedText type="small" themeColor={kind === 'late' ? 'danger' : 'textSecondary'} numberOfLines={2}>
              {detail}
            </ThemedText>
          </Pressable>
        </Link>
        {kind === 'late' && item.canSetStatus ? (
          <Pill title="Done" strong onPress={() => done.mutate()} busy={done.isPending} label={`Mark ${item.title} done`} />
        ) : null}
        {kind === 'free' ? (
          <>
            {manages ? (
              <Pill title={picking ? 'Close' : 'Assign'} onPress={() => setPicking(!picking)} label={`Pick who does ${item.title}`} />
            ) : null}
            <Pill title="I'll do it" strong onPress={() => assign.mutate(myId)} busy={assign.isPending && assign.variables === myId} />
          </>
        ) : null}
      </View>
      {picking ? (
        <View style={styles.chips}>
          {household.members.map((m) => (
            <Chip
              key={m.userId}
              label={m.userId === myId ? `${m.name} (me)` : m.name}
              selected={assign.isPending && assign.variables === m.userId}
              onPress={() => assign.mutate(m.userId)}
            />
          ))}
        </View>
      ) : null}
      {picking && item.repeats ? (
        <ThemedText type="small" themeColor="textSecondary">
          Just this time. Change who usually does it on the chore.
        </ThemedText>
      ) : null}
      <ErrorText error={assign.error ?? done.error} />
    </View>
  );
}

function Pill({ title, onPress, strong, busy, label }: { title: string; onPress: () => void; strong?: boolean; busy?: boolean; label?: string }) {
  const theme = useTheme();
  const color = strong ? theme.onTint : theme.tint;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label ?? title}
      onPress={onPress}
      disabled={busy}
      style={({ pressed }) => [
        styles.pill,
        strong ? { backgroundColor: theme.tint } : { backgroundColor: theme.backgroundElement, borderColor: theme.border, borderWidth: 1 },
        { opacity: pressed ? 0.8 : 1 },
      ]}>
      {busy ? (
        <ActivityIndicator color={color} />
      ) : (
        <ThemedText type="smallBold" style={{ color }}>
          {title}
        </ThemedText>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.three },
  h2: { fontSize: 18, lineHeight: 24, fontWeight: 700 },
  block: { gap: Spacing.two },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  text: { flex: 1, minWidth: 0, gap: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  pill: { minHeight: 36, minWidth: 56, paddingHorizontal: 14, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
