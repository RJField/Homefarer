import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { MealProposalCard } from '@/components/meal-proposal-card';
import { ShoppingTripCard } from '@/components/shopping-trip-card';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button, Card, ErrorText, Loading, Screen, TextField } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api, type ChatMessage, type ChatThread } from '@/lib/api';
import { keys, newId, useChat, useIsOnline, useMe } from '@/lib/queries';
import { RequireSession } from '@/lib/session';

export default function ChatScreen() {
  return (
    <RequireSession>
      <Chat />
    </RequireSession>
  );
}

function Chat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useMe();
  const chat = useChat(id);
  const qc = useQueryClient();
  const online = useIsOnline();
  const [text, setText] = useState('');
  const lastId = chat.data?.messages.at(-1)?.id;

  // Reading the chat marks it read, also when new messages arrive while open.
  useEffect(() => {
    if (!lastId) return;
    api.markChatRead(id).then(() => qc.invalidateQueries({ queryKey: keys.chats, exact: true }));
  }, [id, lastId, qc]);

  const send = useMutation({
    mutationFn: (body: string) => api.sendChatMessage(id, { id: newId(), body }),
    onMutate: (body) => {
      // Show it straight away.
      qc.setQueryData<ChatThread>(keys.chat(id), (old) =>
        old && {
          ...old,
          messages: [
            ...old.messages,
            { id: `pending-${Date.now()}`, authorId: me.data?.user.id ?? null, authorName: me.data?.user.name ?? null, body, attachment: null, createdAt: new Date().toISOString() },
          ],
        },
      );
      setText('');
    },
    onSettled: () => qc.invalidateQueries({ queryKey: keys.chat(id) }),
  });

  if (chat.isPending) return <Loading />;
  if (!chat.data) {
    return (
      <Screen>
        <ErrorText error={chat.error ?? 'Chat not found'} />
      </Screen>
    );
  }
  const submit = () => text.trim() && send.mutate(text.trim());

  return (
    <Screen>
      <Stack.Screen options={{ title: chat.data.title }} />
      {chat.data.messages.length === 0 ? (
        <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
          No messages yet. Say hello.
        </ThemedText>
      ) : null}
      {chat.data.messages.map((m) => (
        <Bubble key={m.id} message={m} mine={m.authorId === me.data?.user.id} myId={me.data?.user.id} showName={chat.data.kind !== 'direct'} chatId={id} />
      ))}
      <Card>
        <View style={styles.composer}>
          <View style={styles.flex}>
            <TextField placeholder="Message" value={text} onChangeText={setText} onSubmitEditing={submit} multiline />
          </View>
          <Button title="Send" onPress={submit} disabled={!text.trim() || !online} />
        </View>
        <ErrorText error={send.error} />
        <ThemedText type="small" themeColor="textSecondary">
          {chat.data.kind === 'household' ? 'Everyone in the household' : chat.data.members.map((m) => m.name).join(', ')} can read this.
        </ThemedText>
      </Card>
    </Screen>
  );
}

function Bubble({ message, mine, myId, showName, chatId }: { message: ChatMessage; mine: boolean; myId?: string; showName: boolean; chatId: string }) {
  const theme = useTheme();
  const color = mine ? { color: theme.onTint } : undefined;
  const a = message.attachment;
  // An item ticked off on a shopping trip: a quiet line, not a message.
  if (a?.type === 'shopping_tick') {
    return (
      <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
        {mine ? 'You' : (message.authorName ?? 'Someone')} ticked {message.body.replace(/^✓\s*/, '')}
      </ThemedText>
    );
  }
  // A shopping trip: who is shopping, the lists, and how far along.
  if (a?.type === 'shopping_trip') {
    return (
      <>
        {message.body ? <Bubble message={{ ...message, attachment: null }} mine={mine} myId={myId} showName={showName} chatId={chatId} /> : null}
        {a.trip ? (
          <View style={[styles.row, mine && styles.mine]}>
            <ShoppingTripCard trip={a.trip} myId={myId} />
          </View>
        ) : null}
      </>
    );
  }
  // A meal suggestion is a card of its own, with votes and the decision.
  if (a?.type === 'meal_proposal' && a.proposal) {
    return (
      <View style={[styles.row, mine && styles.mine]}>
        <MealProposalCard proposal={a.proposal} chatId={chatId} />
      </View>
    );
  }
  return (
    <View style={[styles.row, mine && styles.mine]}>
      <ThemedView type={mine ? undefined : 'backgroundElement'} style={[styles.bubble, mine && { backgroundColor: theme.tint }]}>
        {!mine && showName ? (
          <ThemedText type="smallBold" themeColor="textSecondary">
            {message.authorName}
          </ThemedText>
        ) : null}
        {message.body ? <ThemedText style={color}>{message.body}</ThemedText> : null}
        {a ? (
          a.visible ? (
            <Link href={a.type === 'recipe' ? { pathname: '/recipes/[id]', params: { id: a.id } } : { pathname: '/lists/[id]', params: { id: a.id } }} asChild>
              <Pressable style={StyleSheet.flatten([styles.attachment, { borderColor: mine ? theme.onTint : theme.border }])}>
                <ThemedText type="small" style={color}>
                  {a.type === 'recipe' ? 'Recipe' : 'List'}
                </ThemedText>
                <ThemedText type="smallBold" style={color}>
                  {a.title} ›
                </ThemedText>
              </Pressable>
            </Link>
          ) : (
            <ThemedText type="small" themeColor="textSecondary">
              {a.type === 'meal_proposal' ? 'A meal suggestion' : `Shared a ${a.type === 'recipe' ? 'recipe' : 'list'} you can't open.`}
            </ThemedText>
          )
        ) : null}
      </ThemedView>
    </View>
  );
}

const styles = StyleSheet.create({
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.two },
  flex: { flex: 1 },
  center: { textAlign: 'center' },
  row: { flexDirection: 'row' },
  mine: { justifyContent: 'flex-end' },
  bubble: { maxWidth: '85%', borderRadius: 18, paddingVertical: Spacing.two, paddingHorizontal: Spacing.three, gap: 4 },
  attachment: { borderWidth: 1, borderRadius: 12, padding: Spacing.two, gap: 2 },
});
