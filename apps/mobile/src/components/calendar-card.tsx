import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef } from 'react';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText } from '@/components/ui';
import { api } from '@/lib/api';
import { authClient } from '@/lib/auth';
import { today } from '@/lib/dates';

const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/**
 * Google Calendar: puts the meal plan and family events in a "Homefarer" calendar in the
 * person's own Google account. Google only lets the app see calendars it made.
 */
export function CalendarCard() {
  const qc = useQueryClient();
  const status = useQuery({ queryKey: ['calendar'], queryFn: api.calendarStatus });
  const params = useLocalSearchParams<{ calendar?: string }>();
  const done = () => qc.invalidateQueries({ queryKey: ['calendar'] });

  const connect = useMutation({
    mutationFn: async () => {
      // Google asks the person to allow access, then sends them back here.
      await authClient.linkSocial({
        provider: 'google',
        scopes: [status.data!.scope],
        callbackURL: '/household?calendar=connect',
        errorCallbackURL: '/household?calendar=failed',
      });
    },
  });
  const enable = useMutation({ mutationFn: () => api.enableCalendar(timeZone(), today()), onSuccess: done });
  const disable = useMutation({ mutationFn: api.disableCalendar, onSuccess: done });

  // Back from Google: finish turning it on, once.
  const finished = useRef(false);
  useEffect(() => {
    if (params.calendar === 'connect' && status.data && !status.data.connected && !finished.current) {
      finished.current = true;
      enable.mutate();
      router.setParams({ calendar: undefined });
    }
  }, [params.calendar, status.data, enable]);

  if (!status.data) return null;
  const s = status.data;
  const times = `breakfast ${s.slotTimes.breakfast.start}, lunch ${s.slotTimes.lunch.start}, dinner ${s.slotTimes.dinner.start}`;

  return (
    <Card>
      <ThemedText type="smallBold">Google Calendar</ThemedText>
      {!s.available ? (
        <ThemedText type="small" themeColor="textSecondary">
          Not set up on this server yet. Whoever runs Homefarer can add Google sign-in to turn it on.
        </ThemedText>
      ) : s.connected ? (
        <>
          <ThemedText type="small" themeColor="textSecondary">
            The meal plan ({times}) and the family events you can see are in the Homefarer calendar in your Google Calendar.
          </ThemedText>
          {s.lastError ? <ErrorText error={new Error(`Last update failed: ${s.lastError}`)} /> : null}
          <Button kind="secondary" title="Disconnect and remove the calendar" onPress={() => disable.mutate()} busy={disable.isPending} />
        </>
      ) : (
        <>
          <ThemedText type="small" themeColor="textSecondary">
            Adds a &quot;Homefarer&quot; calendar to your Google account with the meal plan and the family events you can see. Homefarer can only see and
            change calendars it made itself, never your own.
          </ThemedText>
          {params.calendar === 'failed' ? <ErrorText error={new Error("Google didn't give access. Try again.")} /> : null}
          <Button title="Connect Google Calendar" onPress={() => connect.mutate()} busy={connect.isPending || enable.isPending} />
        </>
      )}
      <ErrorText error={connect.error ?? enable.error ?? disable.error} />
    </Card>
  );
}
