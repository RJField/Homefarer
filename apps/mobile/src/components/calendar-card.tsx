import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef } from 'react';
import { StyleSheet } from 'react-native';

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
/** showUnavailable: say that Google isn't set up on this server, for whoever can do something about it. */
export function CalendarCard({ showUnavailable = true }: { showUnavailable?: boolean }) {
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
  const connectOwn = useMutation({
    mutationFn: async () => {
      // Asks Google for the extra access, keeping the Homefarer calendar access too.
      await authClient.linkSocial({
        provider: 'google',
        scopes: [status.data!.scope, status.data!.ownScope],
        callbackURL: '/household?calendar=own',
        errorCallbackURL: '/household?calendar=own-failed',
      });
    },
  });
  const enableOwn = useMutation({
    mutationFn: api.enableOwnCalendars,
    onSuccess: () => {
      done();
      qc.invalidateQueries({ queryKey: ['events'] });
    },
  });
  const disableOwn = useMutation({
    mutationFn: api.disableOwnCalendars,
    onSuccess: () => {
      done();
      qc.removeQueries({ queryKey: ['events', 'own'] });
    },
  });

  // Back from Google: finish turning it on, once.
  const finished = useRef(false);
  useEffect(() => {
    if (params.calendar === 'connect' && status.data && !status.data.connected && !finished.current) {
      finished.current = true;
      enable.mutate();
      router.setParams({ calendar: undefined });
    }
    if (params.calendar === 'own' && status.data?.connected && !status.data.ownCalendars && !finished.current) {
      finished.current = true;
      enableOwn.mutate();
      router.setParams({ calendar: undefined });
    }
  }, [params.calendar, status.data, enable, enableOwn]);

  if (!status.data) return null;
  if (!status.data.available && !showUnavailable) return null;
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
          <ThemedText type="small" themeColor="textSecondary">
            Change a family event there and Homefarer takes the change in for everyone the next time you open Events.
          </ThemedText>
          {s.lastError ? <ErrorText error={new Error(`Last update failed: ${s.lastError}`)} /> : null}
          <ThemedText type="smallBold" style={styles.section}>
            Your own calendars
          </ThemedText>
          {s.ownCalendars ? (
            <>
              <ThemedText type="small" themeColor="textSecondary">
                Your Google events show in Events, in the Living room, and you can add and change them here. Only you see them: they&apos;re read
                from Google when you look and never kept by Homefarer.
              </ThemedText>
              <Button kind="secondary" title="Stop showing my calendar" onPress={() => disableOwn.mutate()} busy={disableOwn.isPending} />
              <ThemedText type="small" themeColor="textSecondary">
                To take the access back from Google as well, remove Homefarer in your Google Account under Security, Third-party
                connections.
              </ThemedText>
            </>
          ) : (
            <>
              <ThemedText type="small" themeColor="textSecondary">
                Optional: show your own Google events in Events, in the Living room, and change them from here. Google will ask you to allow
                Homefarer to see and change events in calendars you own. Calendars only shared with you stay out. Nobody else in the
                household sees your events.
              </ThemedText>
              {params.calendar === 'own-failed' ? <ErrorText error={new Error("Google didn't give access. Try again.")} /> : null}
              <Button title="Show my Google calendar here" onPress={() => connectOwn.mutate()} busy={connectOwn.isPending || enableOwn.isPending} />
            </>
          )}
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
      <ErrorText error={connect.error ?? enable.error ?? disable.error ?? connectOwn.error ?? enableOwn.error ?? disableOwn.error} />
    </Card>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: 8 },
});
