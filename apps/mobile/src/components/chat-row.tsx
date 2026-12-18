import { Link } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { ChatSummary } from '@/lib/api';
import { chatTitle } from '@/lib/dates';

/** One chat in a list: its name, the last message and how many are unread. */
export function ChatRow({ chat: c }: { chat: ChatSummary }) {
  const theme = useTheme();
  return (
    <Link href={{ pathname: '/chats/[id]', params: { id: c.id } }} asChild>
      <Pressable>
        <Card style={styles.row}>
          <View style={styles.text}>
            <ThemedText type="smallBold">{chatTitle(c)}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
              {c.lastMessage
                ? `${c.lastMessage.authorName ? `${c.lastMessage.authorName}: ` : ''}${c.lastMessage.body || (c.lastMessage.hasAttachment ? 'Shared something' : '')}`
                : c.kind === 'household'
                  ? 'Everyone in the household'
                  : 'No messages yet'}
            </ThemedText>
          </View>
          {c.unread > 0 ? (
            <View style={[styles.badge, { backgroundColor: theme.tint }]}>
              <ThemedText type="smallBold" style={{ color: theme.onTint }}>
                {c.unread}
              </ThemedText>
            </View>
          ) : null}
        </Card>
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  text: { flex: 1, gap: 2 },
  badge: { minWidth: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
});
