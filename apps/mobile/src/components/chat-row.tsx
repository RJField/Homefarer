import { Link } from 'expo-router';
import { Fragment } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ChatAvatar } from '@/components/chat-avatar';
import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useRoomColors, useTheme } from '@/hooks/use-theme';
import type { ChatSummary } from '@/lib/api';
import { chatTime, chatTitle } from '@/lib/dates';
import { useMe } from '@/lib/queries';

/** Chats in one card, a hairline between each, like a messenger's list. */
export function ChatList({ chats }: { chats: ChatSummary[] }) {
  const theme = useTheme();
  if (chats.length === 0) return null;
  return (
    <Card style={styles.list}>
      {chats.map((c, i) => (
        <Fragment key={c.id}>
          {i > 0 ? <View style={[styles.divider, { backgroundColor: theme.border }]} /> : null}
          <ChatRow chat={c} />
        </Fragment>
      ))}
    </Card>
  );
}

/** One chat: who it's with, when it last moved, the last message, and how many are unread. */
export function ChatRow({ chat: c }: { chat: ChatSummary }) {
  const theme = useTheme();
  const rooms = useRoomColors();
  const me = useMe();
  const myId = me.data?.user.id;
  const unread = c.unread > 0;
  const live = c.kind === 'trip' && !c.archivedAt;
  const last = c.lastMessage;
  // Between two people, only your own messages need a name on them.
  const author = !last?.authorName ? null : last.authorName === me.data?.user.name ? 'You' : c.kind === 'direct' ? null : last.authorName;
  const preview = last
    ? `${author ? `${author}: ` : ''}${last.body || (last.hasAttachment ? 'Shared something' : '')}`
    : c.kind === 'household'
      ? 'Everyone in the household'
      : 'No messages yet';
  const label = [chatTitle(c), unread ? `${c.unread} unread` : null, preview].filter(Boolean).join('. ');

  return (
    <Link href={{ pathname: '/chats/[id]', params: { id: c.id } }} asChild>
      <Pressable accessibilityLabel={label}>
        <View style={styles.row}>
          <ChatAvatar chat={c} myId={myId} />
          <View style={styles.text}>
            <View style={styles.line}>
              <ThemedText style={[styles.title, unread && styles.bold]} numberOfLines={1}>
                {chatTitle(c)}
                {c.kind === 'household' ? (
                  <ThemedText type="small" themeColor="textSecondary">
                    {' · Everyone'}
                  </ThemedText>
                ) : null}
              </ThemedText>
              <ThemedText type="small" style={{ color: unread ? theme.tint : theme.textSecondary }}>
                {live && !last ? 'now' : chatTime(c.lastMessageAt)}
              </ThemedText>
            </View>
            <View style={styles.line}>
              {live ? <View style={[styles.liveDot, { backgroundColor: rooms.pantry }]} /> : null}
              <ThemedText type="small" themeColor={unread ? 'text' : 'textSecondary'} numberOfLines={1} style={styles.preview}>
                {preview}
              </ThemedText>
              {unread ? (
                <View style={[styles.badge, { backgroundColor: theme.tint }]}>
                  <ThemedText type="smallBold" style={[styles.badgeText, { color: theme.onTint }]}>
                    {c.unread}
                  </ThemedText>
                </View>
              ) : null}
            </View>
          </View>
        </View>
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  list: { padding: 0, gap: 0, overflow: 'hidden' },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: Spacing.three + 44 + Spacing.three,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingVertical: 12,
    paddingHorizontal: Spacing.three,
  },
  text: { flex: 1, gap: 2, minWidth: 0 },
  line: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  title: { flex: 1, fontSize: 16, lineHeight: 22, fontWeight: 600 },
  bold: { fontWeight: 800 },
  preview: { flex: 1 },
  liveDot: { width: 8, height: 8, borderRadius: 4 },
  badge: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  badgeText: { fontSize: 12, lineHeight: 16 },
});
