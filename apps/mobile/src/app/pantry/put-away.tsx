import { formatAmount } from '@homefarer/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Loading, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api } from '@/lib/api';
import { keys, useIsOnline, useMe } from '@/lib/queries';
import { RequireSession } from '@/lib/session';

export default function PutAwayScreen() {
  return (
    <RequireSession>
      <PutAway />
    </RequireSession>
  );
}

/**
 * Back from the shop: what's ticked off on the lists goes into the pantry and
 * off the lists. Things on lists the household shares are picked to start
 * with; things on someone's own list are left for them to pick, since the
 * pantry is seen by everyone at home.
 */
function PutAway() {
  const { lists, then } = useLocalSearchParams<{ lists: string; then?: string }>();
  const ids = (lists ?? '').split(',').filter(Boolean);
  const me = useMe();
  const theme = useTheme();
  const online = useIsOnline();
  const qc = useQueryClient();
  const household = me.data?.households[0];
  const data = useQuery({ queryKey: ['putAway', ...ids], queryFn: () => Promise.all(ids.map((id) => api.list(id))) });
  const ticked = (data.data ?? []).flatMap((l) => l.items.filter((i) => i.checked).map((i) => ({ ...i, list: l })));
  const [picked, setPicked] = useState<string[] | null>(null);

  useEffect(() => {
    if (picked === null && data.data) setPicked(ticked.filter((t) => t.list.visibility === 'household').map((t) => t.id));
  }, [data.data, picked, ticked]);

  function leave() {
    if (then) router.replace({ pathname: '/chats/[id]', params: { id: then } });
    else router.back();
  }

  const putAway = useMutation({
    mutationFn: () => api.putAway(picked ?? []),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.pantry });
      qc.invalidateQueries({ queryKey: keys.lists });
      leave();
    },
  });

  if (data.isPending || picked === null) {
    return data.error ? (
      <Screen>
        <ErrorText error={data.error} />
      </Screen>
    ) : (
      <Loading />
    );
  }

  const many = data.data!.length > 1;
  return (
    <Screen>
      <ThemedText type="small" themeColor="textSecondary">
        Put what you bought into the pantry, so everyone in {household?.name ?? 'your household'} knows it&apos;s at home
        and planned meals leave it off the list. Put-away things leave the list.
      </ThemedText>
      {ticked.length === 0 ? (
        <Card>
          <ThemedText type="small">Nothing is ticked off, so there&apos;s nothing to put away.</ThemedText>
        </Card>
      ) : (
        <Card style={styles.rows}>
          {ticked.map((t) => {
            const on = picked.includes(t.id);
            const amount = formatAmount(t.quantity, t.unit);
            return (
              <Pressable
                key={t.id}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                onPress={() => setPicked(on ? picked.filter((p) => p !== t.id) : [...picked, t.id])}
                style={styles.row}>
                <View style={[styles.box, { borderColor: on ? theme.tint : theme.textSecondary }, on && { backgroundColor: theme.tint }]}>
                  {on ? <ThemedText style={{ color: theme.onTint, fontWeight: 700, fontSize: 13 }}>✓</ThemedText> : null}
                </View>
                <View style={styles.flex}>
                  <ThemedText>
                    {amount ? `${amount} ` : ''}
                    {t.text}
                  </ThemedText>
                  {many || t.list.visibility !== 'household' ? (
                    <ThemedText type="small" themeColor="textSecondary">
                      {t.list.name}
                      {t.list.visibility === 'household' ? '' : ' · only you see this list'}
                    </ThemedText>
                  ) : null}
                </View>
              </Pressable>
            );
          })}
        </Card>
      )}
      <ErrorText error={putAway.error} />
      <View style={styles.actions}>
        <Button kind="secondary" title={ticked.length ? 'Not now' : 'Back'} onPress={leave} style={styles.flex} />
        {ticked.length ? (
          <Button
            title={online ? `Put away ${picked.length}` : 'Needs a connection'}
            onPress={() => putAway.mutate()}
            busy={putAway.isPending}
            disabled={picked.length === 0 || !online}
            style={styles.flex}
          />
        ) : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  rows: { gap: 0, paddingVertical: Spacing.one },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, minHeight: 44, paddingVertical: Spacing.one },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  actions: { flexDirection: 'row', gap: Spacing.two },
});
