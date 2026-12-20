import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';

import { deviceLine, groupBySession, KindFilter, SessionCard } from '@/components/activity-timeline';
import { ThemedText } from '@/components/themed-text';
import { Card, ErrorText, Loading, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { api } from '@/lib/api';
import { RequireSession } from '@/lib/session';

/** Detailed analytics: everything from one IP address over the last 30 days, signed in or not, session by session. */
export default function IpScreen() {
  return (
    <RequireSession>
      <IpActivity />
    </RequireSession>
  );
}

function IpActivity() {
  const { ip } = useLocalSearchParams<{ ip: string }>();
  const [shown, setShown] = useState<Set<string>>(new Set(['page', 'event', 'error']));
  const timeline = useQuery({ queryKey: ['visitors', 'ip', ip], queryFn: () => api.ipTimeline(ip!, 30), enabled: Boolean(ip) });
  if (timeline.isPending) return <Loading />;
  if (!timeline.data)
    return (
      <Screen>
        <ErrorText error={timeline.error} />
      </Screen>
    );
  const t = timeline.data;
  const names = new Map(t.people.map((p) => [p.userId, p.name]));
  // A session can run from signed out to signed in: give each part its own card, so it's clear who it was.
  const sessions = groupBySession(
    t.events.filter((e) => shown.has(e.kind)),
    (e) => `${e.session ?? ''}|${e.userId ?? ''}`,
  );
  const devices = [...new Set(t.events.map(deviceLine).filter(Boolean))];
  return (
    <Screen>
      <Card>
        <ThemedText type="smallBold">{t.ip}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {t.events.length === 0
            ? 'Nothing from this address in the last 30 days.'
            : `${t.events.length >= 1000 ? 'The latest 1,000' : t.events.length} recorded in the last 30 days`}
        </ThemedText>
        {devices.length > 0 ? (
          <ThemedText type="small" themeColor="textSecondary">
            {devices.slice(0, 5).join('\n')}
            {devices.length > 5 ? `\n+${devices.length - 5} more` : ''}
          </ThemedText>
        ) : null}
      </Card>
      <Card>
        <ThemedText type="smallBold">Signed in from here</ThemedText>
        {t.people.length === 0 ? (
          <ThemedText type="small" themeColor="textSecondary">
            Nobody signed in from this address
          </ThemedText>
        ) : (
          t.people.map((p) => (
            <Pressable
              key={p.userId}
              accessibilityRole="button"
              onPress={() => router.push({ pathname: '/visitors/person', params: { id: p.userId } })}
              style={({ pressed }) => [styles.person, { opacity: pressed ? 0.6 : 1 }]}>
              <ThemedText type="small">
                {p.name} <ThemedText type="small" themeColor="textSecondary">{p.email}</ThemedText>
              </ThemedText>
            </Pressable>
          ))
        )}
      </Card>
      <KindFilter shown={shown} onChange={setShown} />
      {sessions.length === 0 ? (
        <ThemedText type="small" themeColor="textSecondary">
          Nothing to show.
        </ThemedText>
      ) : (
        sessions.map((s, i) => {
          const userId = s.events[0]!.userId;
          return (
            <SessionCard
              key={`${s.key}-${i}`}
              events={s.events}
              showIps={false}
              heading={[userId ? (names.get(userId) ?? 'A deleted account') : 'Signed out', deviceLine(s.events[0]!)].filter(Boolean).join(' · ')}
            />
          );
        })
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  person: { paddingVertical: Spacing.one },
});
