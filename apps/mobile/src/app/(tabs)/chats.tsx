import { Link } from 'expo-router';
import { Pressable, StyleSheet } from 'react-native';

import { ChatRow } from '@/components/chat-row';
import { CheckinCard } from '@/components/checkin-card';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Loading, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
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
  // Keep the room header in place while the screen loads.
  if (chats.isPending)
    return (
      <Screen>
        <Loading />
      </Screen>
    );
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
      {chats.data?.map((c) => <ChatRow key={c.id} chat={c} />)}
      <Link href="/chats/new" asChild>
        <Button kind="secondary" title="New chat" onPress={() => {}} />
      </Link>
      <Link href="/chats/archived" asChild>
        <Pressable accessibilityRole="link" style={styles.archived}>
          <ThemedText type="smallBold" themeColor="textSecondary">
            Archived chats ›
          </ThemedText>
        </Pressable>
      </Link>
    </Screen>
  );
}

const styles = StyleSheet.create({
  archived: { alignSelf: 'center', paddingVertical: Spacing.two },
});
