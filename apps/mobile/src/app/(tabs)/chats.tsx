import { Link } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { CheckinCard } from '@/components/checkin-card';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Loading, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useChats, useMe } from '@/lib/queries';
import { RequireSession } from '@/lib/session';

export default function ChatsScreen() {
  return (
    <RequireSession>
      <Chats />
    </RequireSession>
  );
}

function Chats() {
  const me = useMe();
  const chats = useChats();
  const theme = useTheme();
  if (chats.isPending) return <Loading />;
  if (!me.data?.households.length) {
    return (
      <Screen>
        <Card>
          <ThemedText type="small" themeColor="textSecondary">
            Chats are for people in your household. Set up a household first.
          </ThemedText>
        </Card>
      </Screen>
    );
  }
  return (
    <Screen>
      <ErrorText error={chats.error} />
      <CheckinCard />
      {chats.data?.map((c) => (
        <Link key={c.id} href={{ pathname: '/chats/[id]', params: { id: c.id } }} asChild>
          <Pressable>
            <Card style={styles.row}>
              <View style={styles.text}>
                <ThemedText type="smallBold">{c.title}</ThemedText>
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
      ))}
      <Link href="/chats/new" asChild>
        <Button kind="secondary" title="New chat" onPress={() => {}} />
      </Link>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  text: { flex: 1, gap: 2 },
  badge: { minWidth: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
});
