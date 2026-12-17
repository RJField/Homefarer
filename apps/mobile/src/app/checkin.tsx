import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button, Card, ErrorText, Loading, Screen, TextField } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api, type CheckinMessage } from '@/lib/api';
import { today, weekStart } from '@/lib/dates';
import { keys, useCheckin, useIsOnline, useMe } from '@/lib/queries';
import { RequireSession } from '@/lib/session';

export default function CheckinScreen() {
  return (
    <RequireSession>
      <Checkin />
    </RequireSession>
  );
}

function Checkin() {
  const week = weekStart(today());
  const me = useMe();
  const checkin = useCheckin(week);
  const qc = useQueryClient();
  const online = useIsOnline();
  const [text, setText] = useState('');
  const say = useMutation({
    mutationFn: (body: string) => api.sayInCheckin(checkin.data!.id, body),
    // The message shows straight away while the app works out its answer.
    onMutate: () => setText(''),
    onSuccess: (data) => {
      qc.setQueryData(keys.checkin(week), data);
      qc.invalidateQueries({ queryKey: keys.lists });
      qc.invalidateQueries({ queryKey: [...keys.checkin(week), 'peek'] });
    },
    onError: (_e, body) => setText((t) => t || body),
  });

  if (checkin.isPending) return <Loading />;
  if (!checkin.data) {
    return (
      <Screen>
        <ErrorText error={checkin.error} />
      </Screen>
    );
  }
  const c = checkin.data;
  const send = () => text.trim() && say.mutate(text.trim());

  return (
    <Screen>
      <View style={styles.people}>
        {c.members.map((m) => (
          <ThemedText key={m.userId} type="small" themeColor={m.answered ? 'text' : 'textSecondary'}>
            {m.answered ? '✓ ' : '○ '}
            {m.name}
          </ThemedText>
        ))}
      </View>

      {c.ai ? null : (
        <ThemedText type="small" themeColor="textSecondary" style={styles.note}>
          {me.data?.aiAvailable ? 'AI is turned off for your household' : 'AI is off on this server'}, so I only pick
          up plain lists like &quot;oat milk, 2 lemons&quot;. With AI on, I can ask follow-ups, answer questions and change
          what I added.
        </ThemedText>
      )}

      {c.messages.map((m) => (
        <Bubble key={m.id} message={m} mine={m.authorId === me.data?.user.id} />
      ))}
      {say.isPending ? (
        <>
          <Bubble message={{ authorId: me.data?.user.id ?? '', authorName: null, body: say.variables }} mine />
          <Bubble message={{ authorId: null, authorName: null, body: c.ai ? 'Thinking…' : '…' }} mine={false} faded />
        </>
      ) : null}

      <Card>
        <TextField
          placeholder={c.ai ? 'What do you need this week?' : 'What do you need? e.g. oat milk, 2 lemons'}
          value={text}
          onChangeText={setText}
          onSubmitEditing={send}
          returnKeyType="send"
          multiline
        />
        <ErrorText error={say.error} />
        <Button title="Send" onPress={send} busy={say.isPending} disabled={!text.trim() || !online} />
        {c.list ? (
          <Link href={{ pathname: '/lists/[id]', params: { id: c.list.id } }} asChild>
            <Pressable>
              <ThemedText type="small" themeColor="textSecondary">
                Everything goes on {c.list.name} ›
              </ThemedText>
            </Pressable>
          </Link>
        ) : null}
      </Card>
    </Screen>
  );
}

function Bubble({
  message,
  mine,
  faded,
}: {
  message: Pick<CheckinMessage, 'authorId' | 'authorName' | 'body'>;
  mine: boolean;
  faded?: boolean;
}) {
  const theme = useTheme();
  const fromApp = message.authorId === null;
  return (
    <View style={[styles.bubbleRow, mine && styles.mineRow]}>
      <ThemedView
        type={mine ? undefined : 'backgroundElement'}
        style={[styles.bubble, mine && { backgroundColor: theme.tint }, faded && styles.faded]}>
        {mine ? null : (
          <ThemedText type="smallBold" themeColor="textSecondary">
            {fromApp ? 'Homefarer' : message.authorName}
          </ThemedText>
        )}
        <ThemedText style={mine ? { color: theme.onTint } : undefined}>{message.body}</ThemedText>
      </ThemedView>
    </View>
  );
}

const styles = StyleSheet.create({
  people: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.three, justifyContent: 'center' },
  bubbleRow: { flexDirection: 'row' },
  mineRow: { justifyContent: 'flex-end' },
  note: { textAlign: 'center' },
  faded: { opacity: 0.6 },
  bubble: { maxWidth: '85%', borderRadius: 18, paddingVertical: Spacing.two, paddingHorizontal: Spacing.three, gap: 2 },
});
