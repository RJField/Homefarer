import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button, Chip, ErrorText } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { api, type MealProposal, type MealVote } from '@/lib/api';
import { longDay, SLOT_LABEL } from '@/lib/dates';
import { keys } from '@/lib/queries';

const CHOICES: { key: MealVote; label: string }[] = [
  { key: 'yes', label: 'Yes' },
  { key: 'meh', label: 'Meh' },
  { key: 'no', label: 'No' },
];

/** A meal suggestion in the household chat: vote on it, or, if it's yours, decide. */
export function MealProposalCard({ proposal: p, chatId }: { proposal: MealProposal; chatId: string }) {
  const qc = useQueryClient();
  const refresh = () =>
    Promise.all([qc.invalidateQueries({ queryKey: keys.chat(chatId) }), qc.invalidateQueries({ queryKey: keys.proposals })]);
  const vote = useMutation({ mutationFn: (choice: MealVote | null) => api.voteMeal(p.id, choice), onSettled: refresh });
  const accept = useMutation({
    mutationFn: () => api.acceptMeal(p.id),
    onSettled: () => Promise.all([refresh(), qc.invalidateQueries({ queryKey: keys.plan }), qc.invalidateQueries({ queryKey: keys.lists })]),
  });
  const cancel = useMutation({ mutationFn: () => api.cancelMeal(p.id), onSettled: refresh });
  const count = (c: MealVote) => p.votes.filter((v) => v.choice === c).length;
  const open = p.status === 'open';

  return (
    <ThemedView type="backgroundElement" style={styles.card}>
      <ThemedText type="small" themeColor="textSecondary">
        {p.mine ? 'You suggested' : `${p.proposedBy.name} suggested`}
      </ThemedText>
      {p.recipeId ? (
        <Link href={{ pathname: '/recipes/[id]', params: { id: p.recipeId } }} asChild>
          <Pressable>
            <ThemedText type="smallBold">{p.title} ›</ThemedText>
          </Pressable>
        </Link>
      ) : (
        <ThemedText type="smallBold">{p.title}</ThemedText>
      )}
      <ThemedText type="small" themeColor="textSecondary">
        {longDay(p.day)} · {SLOT_LABEL[p.slot]} · serves {p.servings}
      </ThemedText>

      {open ? (
        <View style={styles.row} accessibilityLabel="Your vote">
          {CHOICES.map((c) => (
            <Chip
              key={c.key}
              label={`${c.label}${count(c.key) ? ` ${count(c.key)}` : ''}`}
              selected={p.myVote === c.key}
              // Tapping your vote again takes it back.
              onPress={() => vote.mutate(p.myVote === c.key ? null : c.key)}
            />
          ))}
        </View>
      ) : null}
      {p.votes.length ? (
        <ThemedText type="small" themeColor="textSecondary">
          {p.votes.map((v) => `${v.name}: ${v.choice}`).join(' · ')}
        </ThemedText>
      ) : open ? (
        <ThemedText type="small" themeColor="textSecondary">
          No votes yet.
        </ThemedText>
      ) : null}

      {open && p.mine ? (
        <View style={styles.row}>
          <Button title="Add to the plan" onPress={() => accept.mutate()} busy={accept.isPending} style={styles.flex} />
          <Button kind="secondary" title="Cancel" onPress={() => cancel.mutate()} busy={cancel.isPending} style={styles.flex} />
        </View>
      ) : null}
      {open && !p.mine ? (
        <ThemedText type="small" themeColor="textSecondary">
          {p.proposedBy.name} decides. Your vote helps.
        </ThemedText>
      ) : null}
      {p.status === 'accepted' ? (
        <Pressable onPress={() => router.navigate('/plan')}>
          <ThemedText type="smallBold">On the meal plan ›</ThemedText>
        </Pressable>
      ) : null}
      {p.status === 'cancelled' ? (
        <ThemedText type="small" themeColor="textSecondary">
          Cancelled
        </ThemedText>
      ) : null}
      <ErrorText error={vote.error ?? accept.error ?? cancel.error} />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 18, padding: Spacing.three, gap: Spacing.one, width: '85%' },
  row: { flexDirection: 'row', gap: Spacing.two, flexWrap: 'wrap', alignItems: 'center' },
  flex: { flex: 1 },
});
