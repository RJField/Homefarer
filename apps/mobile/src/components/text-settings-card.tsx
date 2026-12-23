/**
 * For whoever runs this Homefarer: one switch that stops all texts at once,
 * and one for each thing they're used for. Shown once texting is connected.
 */
import type { ServerStatus, TextSettings } from '@homefarer/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { StyleSheet, Switch, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Card, ErrorText } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { api } from '@/lib/api';
import { keys } from '@/lib/queries';

const USES: { key: Exclude<keyof TextSettings, 'enabled'>; title: string; detail: string; needsOutside?: boolean }[] = [
  { key: 'askOutside', title: 'Ask people outside the household', detail: 'Adults can ask someone to help with an event, and they get a reminder.' },
  {
    key: 'aiReads',
    title: 'AI reads their replies',
    detail: 'It tells a yes from a no, and answers questions your text already covers. Off: simple rules look for a yes or no, and every question goes to whoever asked.',
    needsOutside: true,
  },
  {
    key: 'pictures',
    title: 'Pictures',
    detail: 'AI looks at pictures texted to Homefarer, and pictures from outside the household show on the event. Off: only the words count.',
  },
  { key: 'members', title: 'Members can text Homefarer', detail: 'The weekly check-in, and the Home assistant, from their own linked phone.' },
];

export function TextSettingsCard() {
  const qc = useQueryClient();
  const status = useQuery({ queryKey: ['server-status'], queryFn: api.serverStatus });
  const change = useMutation({
    mutationFn: api.setServerTexts,
    onSuccess: (settings) => {
      qc.setQueryData<ServerStatus>(['server-status'], (s) => s && { ...s, texts: { ...s.texts, settings } });
      return qc.invalidateQueries({ queryKey: keys.me });
    },
  });
  const texts = status.data?.texts;
  if (!texts?.settings || texts.provider === 'off') return null;
  const now = { ...texts.settings, ...(change.isPending ? change.variables : null) };

  return (
    <Card>
      <View style={styles.row}>
        <View style={styles.flex}>
          <ThemedText type="smallBold">Text messages</ThemedText>
          <ThemedText type="small" themeColor={now.enabled ? 'textSecondary' : 'danger'} accessibilityLiveRegion="polite">
            {now.enabled
              ? 'Turn this off to stop every text on this server at once.'
              : 'Stopped. Nothing is sent, not even reminders, and texts that arrive aren’t read or kept. STOP still counts.'}
          </ThemedText>
        </View>
        <Switch accessibilityLabel="Text messages" value={now.enabled} onValueChange={(enabled) => change.mutate({ enabled })} disabled={change.isPending} />
      </View>
      {now.enabled
        ? USES.filter((u) => !u.needsOutside || now.askOutside).map((u) => (
            <View key={u.key} style={styles.row}>
              <View style={styles.flex}>
                <ThemedText>{u.title}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {u.detail}
                </ThemedText>
              </View>
              <Switch accessibilityLabel={u.title} value={now[u.key]} onValueChange={(on) => change.mutate({ [u.key]: on })} disabled={change.isPending} />
            </View>
          ))
        : null}
      <ErrorText error={change.error} />
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 44 },
  flex: { flex: 1 },
});
