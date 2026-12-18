import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, ErrorText, Loading, Screen } from '@/components/ui';
import { visibilityLabel } from '@/components/visibility-label';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api } from '@/lib/api';
import { keys, useIsOnline, useLists, useMe, useTrips } from '@/lib/queries';
import { RequireSession } from '@/lib/session';

export default function StartShoppingScreen() {
  return (
    <RequireSession>
      <StartShopping />
    </RequireSession>
  );
}

/**
 * Going shopping: pick the lists, choose whether to tell the family, go. Opened from a list's cart button, that list
 * is picked to start with; add others here.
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
  const start = useMutation({
    mutationFn: api.startTrip,
    onSuccess: (trip) => {
      qc.setQueryData(keys.trip(trip.id), trip);
      qc.invalidateQueries({ queryKey: keys.trips });
      qc.invalidateQueries({ queryKey: keys.chats, exact: true });
      router.replace({ pathname: '/shop/[id]', params: { id: trip.id } });
    },
  });

  const going = trips.data?.find((t) => t.shopper.userId === me.data?.user.id);
  if (going) return <Redirect href={{ pathname: '/shop/[id]', params: { id: going.id } }} />;
  if (lists.isPending || me.isPending) return <Loading />;

  // The household's own lists and the person's private ones; not ones from another household.
  const choices = (lists.data ?? []).filter((l) => l.householdId === household?.id || (l.householdId === null && l.ownerId === me.data?.user.id));
  // Start with the list you came from, or else every shared list that has something on it.
  const chosen =
    picked ??
    (from && choices.some((l) => l.id === from)
      ? [from]
      : choices.filter((l) => l.visibility === 'household' && l.openItems > 0).map((l) => l.id));
  const toggle = (id: string) => setPicked(chosen.includes(id) ? chosen.filter((p) => p !== id) : [...chosen, id]);
  const items = choices.filter((l) => chosen.includes(l.id)).reduce((n, l) => n + l.openItems, 0);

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
            Make a list in the Pantry first, with the New list button.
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
        onPress={() => start.mutate({ listIds: chosen, announce })}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  items: { gap: 0, paddingVertical: Spacing.one },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingVertical: Spacing.two, minHeight: 44 },
  checkbox: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  tick: { fontSize: 14, lineHeight: 16, fontWeight: 700 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
});
