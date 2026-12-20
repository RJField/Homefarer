import type { ActivityEvent } from '@homefarer/shared';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Card, Chip } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/**
 * Detailed analytics: a run of recorded activity as cards, one per session,
 * newest first. Shared by one person's activity and one IP address's.
 */

export const KINDS = ['page', 'event', 'error', 'api'] as const;
const KIND_LABEL = { page: 'Screens', event: 'Actions', error: 'Errors', api: 'API calls', timing: 'Screen time' } as const;

/** Chips to pick which kinds of activity show. */
export function KindFilter({ shown, onChange }: { shown: Set<string>; onChange: (next: Set<string>) => void }) {
  return (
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
            onChange(next);
          }}
        />
      ))}
    </View>
  );
}

/** Runs of events from the same session (and, for signed-out visits, the same visitor), in the order they came. */
export function groupBySession<E extends ActivityEvent>(events: E[], key: (e: E) => string | null = (e) => e.session): { key: string | null; events: E[] }[] {
  const out: { key: string | null; events: E[] }[] = [];
  for (const e of events) {
    const last = out.at(-1);
    const k = key(e);
    if (last && last.key === k) last.events.push(e);
    else out.push({ key: k, events: [e] });
  }
  return out;
}

/** One session's activity. `heading` adds a line under the time, such as who it was; `showIps` lists the addresses it came from. */
export function SessionCard<E extends ActivityEvent>({ events, heading, showIps = true }: { events: E[]; heading?: string; showIps?: boolean }) {
  const theme = useTheme();
  const first = events.at(-1)!;
  const last = events[0]!;
  const minutes = Math.round((Date.parse(last.at) - Date.parse(first.at)) / 60_000);
  const ips = showIps ? [...new Set(events.map((e) => e.ip).filter(Boolean))] : [];
  return (
    <Card>
      <ThemedText type="smallBold">
        {new Date(first.at).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
        {minutes > 0 ? ` · ${minutes} min` : ''}
      </ThemedText>
      {heading ? (
        <ThemedText type="small" themeColor="textSecondary">
          {heading}
        </ThemedText>
      ) : null}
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

/** Platform, device, system, browser, version and country of a recorded event, as one line. */
export const deviceLine = (e: ActivityEvent) =>
  [e.platform, e.device, e.os, e.browser, e.appVersion && `v${e.appVersion}`, e.country].filter(Boolean).join(' · ');

function describe(e: ActivityEvent): string {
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
