import { parseQuickEntry } from '@homefarer/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button, ErrorText, TextField } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { api, type TripRequest } from '@/lib/api';
import { keys, useIsOnline } from '@/lib/queries';

/** Everything that shows a late addition: the trip, its chat, the lists. */
function useRefresh(r: { tripId: string }) {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: keys.trips }),
      qc.invalidateQueries({ queryKey: ['chats'] }),
      qc.invalidateQueries({ queryKey: keys.lists }),
      qc.invalidateQueries({ queryKey: keys.trip(r.tripId) }),
    ]);
}

const STATUS: Record<Exclude<TripRequest['status'], 'open'>, string> = {
  added: 'On the list',
  declined: 'Not this time',
  withdrawn: 'Taken back',
};

/**
 * "Can you also get...?" in the trip's chat and on the shopper's list. Like a
 * meal suggestion, but the shopper decides: they add it to the list or say
 * no. The person who asked can take it back while it's open.
 */
export function TripRequestCard({ request: r, inList = false }: { request: TripRequest; inList?: boolean }) {
  const refresh = useRefresh(r);
  const online = useIsOnline();
  const decide = useMutation({ mutationFn: (action: 'add' | 'decline' | 'withdraw') => api.decideRequest(r, action), onSettled: refresh });
  const open = r.status === 'open' && !r.tripOver;
  const who = r.mine ? 'You asked' : `${r.requestedBy.name} asks`;

  return (
    <ThemedView type={inList ? 'backgroundSelected' : 'backgroundElement'} style={[styles.card, !inList && styles.inChat]}>
      <ThemedText type="small" themeColor="textSecondary">
        {r.toDecide ? `${who} you for` : r.mine ? `You asked ${r.shopper.name} for` : `${who} ${r.shopper.name} for`}
      </ThemedText>
      <ThemedText type="smallBold">{r.label}</ThemedText>
      {open && r.toDecide ? (
        <View style={styles.row}>
          <Button title="Add to the list" onPress={() => decide.mutate('add')} busy={decide.isPending && decide.variables === 'add'} disabled={!online} style={styles.flex} />
          <Button kind="secondary" title="No" onPress={() => decide.mutate('decline')} busy={decide.isPending && decide.variables === 'decline'} disabled={!online} style={styles.flex} />
        </View>
      ) : null}
      {open && !r.toDecide ? (
        <View style={styles.row}>
          <ThemedText type="small" themeColor="textSecondary" style={styles.flex}>
            Waiting for {r.shopper.name} to add it.
          </ThemedText>
          {r.mine ? <Button kind="secondary" title="Take back" onPress={() => decide.mutate('withdraw')} busy={decide.isPending} disabled={!online} /> : null}
        </View>
      ) : null}
      {r.status === 'open' && r.tripOver ? (
        <ThemedText type="small" themeColor="textSecondary">
          The trip ended first.
        </ThemedText>
      ) : null}
      {r.status !== 'open' ? (
        <ThemedText type="small" themeColor="textSecondary">
          {STATUS[r.status]}
        </ThemedText>
      ) : null}
      <ErrorText error={decide.error} />
    </ThemedView>
  );
}

/** "Ask Robin for something": for everyone but the shopper, while the trip is on. */
export function AskShopper({ tripId, shopperName, compact = false }: { tripId: string; shopperName: string; compact?: boolean }) {
  const refresh = useRefresh({ tripId });
  const online = useIsOnline();
  const [text, setText] = useState('');
  const ask = useMutation({
    mutationFn: (entry: string) => {
      const { text, quantity, unit } = parseQuickEntry(entry);
      return api.askShopper(tripId, { text, quantity, unit });
    },
    onSuccess: () => setText(''),
    onSettled: refresh,
  });
  const submit = () => text.trim() && ask.mutate(text.trim());
  return (
    <View style={styles.ask}>
      <View style={styles.askRow}>
        <View style={styles.flex}>
          <TextField
            placeholder={`Ask ${shopperName} for…`}
            accessibilityLabel={`Ask ${shopperName} to get something`}
            value={text}
            onChangeText={setText}
            onSubmitEditing={submit}
            submitBehavior="submit"
            returnKeyType="send"
          />
        </View>
        <Button kind="secondary" title="Ask" onPress={submit} disabled={!text.trim() || !online} busy={ask.isPending} />
      </View>
      {compact ? null : (
        <ThemedText type="small" themeColor="textSecondary">
          {shopperName} gets a notification and adds it to the list, or says no.
        </ThemedText>
      )}
      <ErrorText error={ask.error} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 18, padding: Spacing.three, gap: Spacing.one },
  inChat: { width: '85%' },
  row: { flexDirection: 'row', gap: Spacing.two, flexWrap: 'wrap', alignItems: 'center' },
  flex: { flex: 1 },
  ask: { gap: Spacing.one },
  askRow: { flexDirection: 'row', gap: Spacing.two, alignItems: 'flex-end' },
});
