import type { PersonTimeline } from '@homefarer/shared';
import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Card, Chip, ErrorText, Loading, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api } from '@/lib/api';
import { RequireSession } from '@/lib/session';

/** Detailed analytics: one person's recent activity, session by session, newest first. */
export default function PersonScreen() {
  return (
    <RequireSession>
      <Person />
    </RequireSession>
  );
}

const KINDS = ['page', 'event', 'error', 'api'] as const;
const KIND_LABEL = { page: 'Screens', event: 'Actions', error: 'Errors', api: 'API calls', timing: 'Screen time' } as const;

function Person() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [shown, setShown] = useState<Set<string>>(new Set(['page', 'event', 'error']));
  const timeline = useQuery({ queryKey: ['visitors', 'person', id], queryFn: () => api.personTimeline(id!, 30), enabled: Boolean(id) });
  if (timeline.isPending) return <Loading />;
  if (!timeline.data)
    return (
      <Screen>
        <ErrorText error={timeline.error} />
      </Screen>
    );
  const t = timeline.data;
  const events = t.events.filter((e) => shown.has(e.kind));
  const sessions = group(events);
  const latest = t.events[0];
  return (
    <Screen>
      <Card>
        <ThemedText type="smallBold">{t.name}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {t.email}
          {latest ? ` · ${[latest.platform, latest.device, latest.os, latest.browser, latest.appVersion && `v${latest.appVersion}`, latest.country, latest.ip].filter(Boolean).join(' · ')}` : ''}
        </ThemedText>
        {t.optedOut ? (
          <ThemedText type="small" themeColor="textSecondary">
            {t.name} has opted out: nothing new of theirs is recorded.
          </ThemedText>
        ) : null}
      </Card>
      <View style={styles.filters}>
        {KINDS.map((k) => (
          <Chip
            key={k}
            role="checkbox"
            label={KIND_LABEL[k]}
            selected={shown.has(k)}
            onPress={() => {
              const next = new Set(shown);
              if (next.has(k)) next.delete(k);
              else next.add(k);
              setShown(next);
            }}
          />
        ))}
      </View>
      {sessions.length === 0 ? (
        <ThemedText type="small" themeColor="textSecondary">
          Nothing in the last 30 days.
        </ThemedText>
      ) : (
        sessions.map((s, i) => <SessionCard key={`${s.session}-${i}`} events={s.events} />)
      )}
    </Screen>
  );
}

type Entry = PersonTimeline['events'][number];

/** Runs of events from the same session, in the order they came. */
function group(events: Entry[]): { session: string | null; events: Entry[] }[] {
  const out: { session: string | null; events: Entry[] }[] = [];
  for (const e of events) {
    const last = out.at(-1);
    if (last && last.session === e.session) last.events.push(e);
    else out.push({ session: e.session, events: [e] });
  }
  return out;
}

function SessionCard({ events }: { events: Entry[] }) {
  const theme = useTheme();
  const first = events.at(-1)!;
  const last = events[0]!;
  const minutes = Math.round((Date.parse(last.at) - Date.parse(first.at)) / 60_000);
  const ips = [...new Set(events.map((e) => e.ip).filter(Boolean))];
  return (
    <Card>
      <ThemedText type="smallBold">
        {new Date(first.at).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
        {minutes > 0 ? ` · ${minutes} min` : ''}
      </ThemedText>
      {ips.length > 0 ? (
        <ThemedText type="small" themeColor="textSecondary">
          From {ips.join(', ')}
        </ThemedText>
      ) : null}
      {events.map((e, i) => (
        <View key={i} style={styles.row}>
          <ThemedText type="small" themeColor="textSecondary" style={styles.time}>
            {new Date(e.at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', second: '2-digit' })}
          </ThemedText>
          <ThemedText type="small" style={[styles.flex, e.kind === 'error' ? { color: theme.danger } : null]}>
            {describe(e)}
          </ThemedText>
        </View>
      ))}
    </Card>
  );
}

function describe(e: Entry): string {
  switch (e.kind) {
    case 'page':
      return `Opened ${e.path}`;
    case 'event': {
      const props = e.props ? Object.entries(e.props).map(([k, v]) => `${k}: ${v}`).join(', ') : '';
      return `${e.name}${props ? ` (${props})` : ''}`;
    }
    case 'error':
      return `Error: ${e.name}${e.path ? ` on ${e.path}` : ''}`;
    case 'timing':
      return `${Math.round((e.durationMs ?? 0) / 1000)} s on ${e.path}`;
    case 'api':
      return `${e.path} → ${e.status}${e.durationMs !== null ? ` in ${e.durationMs} ms` : ''}`;
  }
}

const styles = StyleSheet.create({
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  row: { flexDirection: 'row', gap: Spacing.two },
  time: { width: 92 },
  flex: { flex: 1 },
});
