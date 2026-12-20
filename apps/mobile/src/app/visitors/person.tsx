import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { deviceLine, groupBySession, KindFilter, SessionCard } from '@/components/activity-timeline';
import { ThemedText } from '@/components/themed-text';
import { Card, ErrorText, Loading, Screen } from '@/components/ui';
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
  const sessions = groupBySession(t.events.filter((e) => shown.has(e.kind)));
  const latest = t.events[0];
  return (
    <Screen>
      <Card>
        <ThemedText type="smallBold">{t.name}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {t.email}
          {latest ? ` · ${[deviceLine(latest), latest.ip].filter(Boolean).join(' · ')}` : ''}
        </ThemedText>
        {t.optedOut ? (
          <ThemedText type="small" themeColor="textSecondary">
            {t.name} has opted out: nothing new of theirs is recorded.
          </ThemedText>
        ) : null}
      </Card>
      <KindFilter shown={shown} onChange={setShown} />
      {sessions.length === 0 ? (
        <ThemedText type="small" themeColor="textSecondary">
          Nothing in the last 30 days.
        </ThemedText>
      ) : (
        sessions.map((s, i) => <SessionCard key={`${s.key}-${i}`} events={s.events} />)
      )}
    </Screen>
  );
}
