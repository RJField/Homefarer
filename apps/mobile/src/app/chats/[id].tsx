import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, Stack, router, useLocalSearchParams } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { Fragment, useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useBottomInset } from '@/components/keyboard-space';
import { ChatAvatar, PersonAvatar } from '@/components/chat-avatar';
import { MealProposalCard } from '@/components/meal-proposal-card';
import { ShoppingTripCard } from '@/components/shopping-trip-card';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { TripRequestCard } from '@/components/trip-request-card';
import { ErrorText, Loading } from '@/components/ui';
import { MaxContentWidth, Spacing, mix } from '@/constants/theme';
import { useRoomColors, useTheme } from '@/hooks/use-theme';
import { api, type ChatMessage, type ChatThread } from '@/lib/api';
import { chatTitle, clockOf, dayOf, toDay } from '@/lib/dates';
import { keys, newId, useChat, useIsOnline, useMe } from '@/lib/queries';
import { RequireSession } from '@/lib/session';

export default function ChatScreen() {
  return (
    <RequireSession>
      <Chat />
    </RequireSession>
  );
}

/** Messages from one person this close together read as one run: one name, one face, one time. */
const RUN_GAP_MS = 5 * 60_000;

function Chat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const bottomInset = useBottomInset();
  const me = useMe();
  const chat = useChat(id);
  const qc = useQueryClient();
  const online = useIsOnline();
  const [text, setText] = useState('');
  const scroll = useRef<ScrollViewInstance>(null);
  const placed = useRef(false);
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
      qc.setQueryData<ChatThread>(
        keys.chat(id),
        (old) =>
          old && {
            ...old,
            messages: [
              ...old.messages,
              {
                id: `pending-${Date.now()}`,
                authorId: me.data?.user.id ?? null,
                authorName: me.data?.user.name ?? null,
                body,
                attachment: null,
                createdAt: new Date().toISOString(),
              },
            ],
          },
      );
      setText('');
    },
    onSettled: () => qc.invalidateQueries({ queryKey: keys.chat(id) }),
  });

  const c = chat.data;
  const myId = me.data?.user.id;
  const header = (
    <View
      style={[
        styles.header,
        {
          paddingTop: insets.top + Spacing.two,
          backgroundColor: theme.background,
          borderBottomColor: theme.border,
        },
      ]}>
      <View style={styles.headerInner}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back to chats"
          hitSlop={12}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/chats'))}
          style={({ pressed }) => [styles.back, pressed && { opacity: 0.6 }]}>
          <SymbolView
            name={{
              ios: 'chevron.left',
              android: 'arrow_back',
              web: 'arrow_back',
            }}
            tintColor={theme.tint}
            size={22}
          />
        </Pressable>
        {c ? (
          <>
            <ChatAvatar chat={c} myId={myId} size={38} />
            <View style={styles.headerText} accessible accessibilityRole="header">
              <ThemedText style={styles.headerTitle} numberOfLines={1}>
                {chatTitle(c)}
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary" numberOfLines={1} style={styles.headerSub}>
                {c.kind === 'household' || c.kind === 'trip'
                  ? 'Everyone in the household'
                  : c.kind === 'direct'
                    ? `Just you and ${c.members.find((m) => m.userId !== myId)?.name ?? 'them'}`
                    : c.members.map((m) => (m.userId === myId ? 'You' : m.name)).join(', ')}
              </ThemedText>
            </View>
          </>
        ) : null}
      </View>
    </View>
  );

  if (chat.isPending || !c) {
    return (
      <ThemedView style={styles.fill}>
        <Stack.Screen options={{ headerShown: false }} />
        {header}
        {chat.isPending ? <Loading /> : <ErrorText error={chat.error ?? 'Chat not found'} />}
      </ThemedView>
    );
  }
  const submit = () => text.trim() && online && send.mutate(text.trim());
  const canSend = Boolean(text.trim()) && online;
  const several = c.kind !== 'direct';

  return (
    <ThemedView style={styles.fill}>
      <Stack.Screen options={{ headerShown: false, title: chatTitle(c) }} />
      {header}
      {/* On Android every screen already keeps clear of the keyboard (DockLayout). */}
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          ref={scroll}
          style={styles.fill}
          contentContainerStyle={styles.messages}
          keyboardShouldPersistTaps="handled"
          // Open at the newest message, and follow new ones in.
          onContentSizeChange={() => {
            scroll.current?.scrollToEnd({ animated: placed.current });
            placed.current = true;
          }}>
          {c.archivedAt ? (
            <ThemedView type="backgroundSelected" style={styles.pill}>
              <ThemedText type="smallBold">Archived {archivedOn(c.archivedAt)}</ThemedText>
            </ThemedView>
          ) : null}
          {c.messages.length === 0 ? (
            <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
              No messages yet. Say hello.
            </ThemedText>
          ) : null}
          {c.messages.map((m, i) => {
            const prev = c.messages[i - 1];
            const next = c.messages[i + 1];
            const newDay = !prev || toDay(new Date(prev.createdAt)) !== toDay(new Date(m.createdAt));
            const startsRun = newDay || !sameRun(prev!, m);
            const endsRun = !next || toDay(new Date(next.createdAt)) !== toDay(new Date(m.createdAt)) || !sameRun(m, next);
            return (
              <Fragment key={m.id}>
                {newDay ? (
                  <View style={[styles.day, { backgroundColor: theme.backgroundSelected }]}>
                    <ThemedText type="smallBold" themeColor="textSecondary" style={styles.dayText}>
                      {dayOf(m.createdAt)}
                    </ThemedText>
                  </View>
                ) : null}
                <Message
                  message={m}
                  mine={m.authorId === myId}
                  myId={myId}
                  chatId={id}
                  showName={several && startsRun}
                  showFace={endsRun}
                  showTime={endsRun}
                  first={startsRun}
                />
              </Fragment>
            );
          })}
          {c.archivedAt ? (
            <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
              {c.kind === 'trip' ? 'This shopping trip is over, so its chat is archived.' : 'This chat is archived.'} You can read it, but not reply.
            </ThemedText>
          ) : null}
        </ScrollView>
        {c.archivedAt ? (
          <View style={{ height: insets.bottom }} />
        ) : (
          <View
            style={[
              styles.composerBar,
              {
                borderTopColor: theme.border,
                backgroundColor: theme.background,
                paddingBottom: Math.max(bottomInset, Spacing.two),
              },
            ]}>
            <ErrorText error={send.error} />
            <View style={styles.composer}>
              <TextInput
                placeholder={c.kind === 'household' || c.kind === 'trip' ? 'Message everyone' : 'Message'}
                placeholderTextColor={theme.textSecondary}
                accessibilityLabel="Message"
                value={text}
                onChangeText={setText}
                onSubmitEditing={submit}
                submitBehavior={Platform.OS === 'web' ? 'submit' : undefined}
                multiline
                numberOfLines={1}
                style={[
                  styles.input,
                  {
                    color: theme.text,
                    backgroundColor: theme.backgroundElement,
                    borderColor: theme.border,
                  },
                ]}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Send"
                accessibilityState={{ disabled: !canSend }}
                disabled={!canSend}
                onPress={submit}
                style={({ pressed }) => [
                  styles.send,
                  {
                    backgroundColor: canSend ? theme.tint : theme.backgroundSelected,
                    opacity: pressed ? 0.85 : 1,
                  },
                ]}>
                <SymbolView
                  name={{
                    ios: 'arrow.up',
                    android: 'arrow_upward',
                    web: 'arrow_upward',
                  }}
                  tintColor={canSend ? theme.onTint : theme.textSecondary}
                  size={20}
                />
              </Pressable>
            </View>
          </View>
        )}
      </KeyboardAvoidingView>
    </ThemedView>
  );
}

/** Two messages from the same person, a few minutes apart, and both plain words rather than cards or ticks. */
function sameRun(a: ChatMessage, b: ChatMessage): boolean {
  const plain = (m: ChatMessage) => !m.attachment || m.attachment.type === 'recipe' || m.attachment.type === 'list';
  return a.authorId === b.authorId && plain(a) && plain(b) && new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime() < RUN_GAP_MS;
}

/** "today", "yesterday", "on Thu 17 Dec" */
function archivedOn(iso: string): string {
  const d = dayOf(iso);
  return d === 'Today' || d === 'Yesterday' ? d.toLowerCase() : `on ${d}`;
}

const FACE = 28;

function Message({
  message,
  mine,
  myId,
  chatId,
  showName,
  showFace,
  showTime,
  first,
}: {
  message: ChatMessage;
  mine: boolean;
  myId?: string;
  chatId: string;
  showName: boolean;
  showFace: boolean;
  showTime: boolean;
  first: boolean;
}) {
  const theme = useTheme();
  const rooms = useRoomColors();
  const a = message.attachment;
  const who = mine ? 'You' : (message.authorName ?? 'Someone');
  // An item ticked off on a shopping trip: a quiet line, not a message.
  if (a?.type === 'shopping_tick') {
    return (
      <View style={styles.tick}>
        <SymbolView name={{ ios: 'cart', android: 'shopping_cart', web: 'shopping_cart' }} tintColor={rooms.pantry} size={13} />
        <ThemedText type="small" themeColor="textSecondary" style={styles.tickText}>
          {who} ticked {message.body.replace(/^✓\s*/, '')} · {clockOf(message.createdAt)}
        </ThemedText>
      </View>
    );
  }
  // Cards for a shopping trip, a "can you also get...?" and a meal suggestion stand on their own.
  let card = null;
  if (a?.type === 'shopping_trip' && a.trip) card = <ShoppingTripCard trip={a.trip} myId={myId} />;
  if (a?.type === 'trip_request' && a.request) card = <TripRequestCard request={a.request} />;
  if (a?.type === 'meal_proposal' && a.proposal) card = <MealProposalCard proposal={a.proposal} chatId={chatId} />;
  const words =
    a?.type === 'shopping_trip' || a?.type === 'trip_request' || a?.type === 'meal_proposal' ? (a.type === 'shopping_trip' ? message.body : '') : message.body;
  const bubble =
    words || a?.type === 'recipe' || a?.type === 'list' || (a?.type === 'meal_proposal' && !card) ? (
      <Bubble message={message} body={words} mine={mine} tail={showFace} />
    ) : null;

  return (
    <View style={[styles.message, first && styles.runStart]}>
      {showName && !mine ? (
        <ThemedText type="smallBold" themeColor="textSecondary" style={styles.name}>
          {who}
        </ThemedText>
      ) : null}
      <View style={[styles.line, mine && styles.mine]}>
        {mine ? null : showFace ? <PersonAvatar userId={message.authorId} size={FACE} /> : <View style={styles.faceSpace} />}
        <View style={[styles.stack, mine ? styles.stackMine : null]}>
          {bubble}
          {card ? <View style={[styles.card, mine && styles.cardMine]}>{card}</View> : null}
        </View>
      </View>
      {showTime ? (
        <ThemedText
          type="small"
          themeColor="textSecondary"
          style={[styles.time, mine ? styles.timeMine : styles.timeTheirs, { color: mix(theme.textSecondary, theme.background, 0.15) }]}>
          {clockOf(message.createdAt)}
        </ThemedText>
      ) : null}
    </View>
  );
}

function Bubble({ message, body, mine, tail }: { message: ChatMessage; body: string; mine: boolean; tail: boolean }) {
  const theme = useTheme();
  const color = mine ? { color: theme.onTint } : undefined;
  const a = message.attachment;
  const link = a && (a.type === 'recipe' || a.type === 'list') ? a : null;
  return (
    <View style={[styles.bubble, { backgroundColor: mine ? theme.tint : theme.backgroundSelected }, tail && (mine ? styles.tailMine : styles.tailTheirs)]}>
      {body ? <ThemedText style={[styles.body, color]}>{body}</ThemedText> : null}
      {link ? (
        link.visible ? (
          <Link href={link.type === 'recipe' ? { pathname: '/recipes/[id]', params: { id: link.id } } : { pathname: '/lists/[id]', params: { id: link.id } }} asChild>
            <Pressable style={StyleSheet.flatten([styles.attachment, { borderColor: mine ? theme.onTint : theme.border }])}>
              <ThemedText type="small" style={color}>
                {link.type === 'recipe' ? 'Recipe' : 'List'}
              </ThemedText>
              <ThemedText type="smallBold" style={color}>
                {link.title} ›
              </ThemedText>
            </Pressable>
          </Link>
        ) : (
          <ThemedText type="small" style={color ?? { color: theme.textSecondary }}>
            Shared a {link.type === 'recipe' ? 'recipe' : 'list'} you can&apos;t open.
          </ThemedText>
        )
      ) : a && a.type === 'meal_proposal' ? (
        <ThemedText type="small" style={color ?? { color: theme.textSecondary }}>
          A meal suggestion
        </ThemedText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  header: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingBottom: Spacing.two + 2,
    paddingHorizontal: Spacing.two + 4,
  },
  headerInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two + 2,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  back: {
    width: 32,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerText: { flex: 1, minWidth: 0 },
  headerTitle: { fontSize: 17, lineHeight: 22, fontWeight: 700 },
  headerSub: { fontSize: 13, lineHeight: 17 },
  messages: {
    padding: Spacing.three,
    paddingHorizontal: 14,
    gap: 2,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  center: { textAlign: 'center', marginVertical: Spacing.two },
  pill: {
    alignSelf: 'center',
    borderRadius: 999,
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.three,
  },
  day: {
    alignSelf: 'center',
    borderRadius: 999,
    paddingVertical: 3,
    paddingHorizontal: 11,
    marginTop: Spacing.three,
    marginBottom: Spacing.one,
  },
  dayText: { fontSize: 12, lineHeight: 16 },
  message: { gap: 2 },
  runStart: { marginTop: Spacing.two },
  name: { fontSize: 12.5, lineHeight: 16, marginLeft: FACE + Spacing.two + 4 },
  line: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.two },
  mine: { justifyContent: 'flex-end' },
  faceSpace: { width: FACE },
  stack: {
    flexShrink: 1,
    maxWidth: '82%',
    gap: Spacing.one,
    alignItems: 'flex-start',
  },
  stackMine: { alignItems: 'flex-end' },
  bubble: {
    borderRadius: 20,
    paddingVertical: 8,
    paddingHorizontal: 13,
    gap: 4,
  },
  tailMine: { borderBottomRightRadius: 6 },
  tailTheirs: { borderBottomLeftRadius: 6 },
  body: { fontSize: 16, lineHeight: 22 },
  card: { alignSelf: 'stretch', minWidth: 260 },
  cardMine: { alignSelf: 'flex-end' },
  time: { fontSize: 11.5, lineHeight: 15, marginTop: 1 },
  timeMine: { textAlign: 'right', marginRight: 4 },
  timeTheirs: { marginLeft: FACE + Spacing.two + 4 },
  tick: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginVertical: Spacing.one + 2,
  },
  tickText: { fontSize: 12.5, lineHeight: 17 },
  attachment: {
    borderWidth: 1,
    borderRadius: 12,
    padding: Spacing.two,
    gap: 2,
  },
  composerBar: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: Spacing.two,
    paddingHorizontal: Spacing.three - 4,
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: Spacing.two,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  input: {
    flex: 1,
    minHeight: 42,
    maxHeight: 140,
    borderRadius: 21,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 10,
    fontSize: 16,
    outlineWidth: 0,
    outlineStyle: 'none',
  } as object,
  send: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
