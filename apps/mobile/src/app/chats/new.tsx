import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, ErrorText, Screen, TextField } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { api } from '@/lib/api';
import { keys, useMe } from '@/lib/queries';
import { RequireSession } from '@/lib/session';

export default function NewChatScreen() {
  return (
    <RequireSession>
      <NewChat />
    </RequireSession>
  );
}

function NewChat() {
  const me = useMe();
  const qc = useQueryClient();
  const [picked, setPicked] = useState<string[]>([]);
  const [title, setTitle] = useState('');
  const others = me.data?.households[0]?.members.filter((m) => m.userId !== me.data?.user.id) ?? [];
  const start = useMutation({
    mutationFn: () => api.startChat({ memberIds: picked, title: picked.length > 1 && title.trim() ? title.trim() : null }),
    onSuccess: (chat) => {
      qc.invalidateQueries({ queryKey: keys.chats });
      router.replace({ pathname: '/chats/[id]', params: { id: chat.id } });
    },
  });

  return (
    <Screen>
      <Card>
        <ThemedText type="smallBold">Who with?</ThemedText>
        {others.length === 0 ? (
          <ThemedText type="small" themeColor="textSecondary">
            Invite someone to your household first.
          </ThemedText>
        ) : null}
        <View style={styles.chips}>
          {others.map((m) => (
            <Chip
              key={m.userId}
              label={m.name}
              selected={picked.includes(m.userId)}
              onPress={() => setPicked(picked.includes(m.userId) ? picked.filter((p) => p !== m.userId) : [...picked, m.userId])}
            />
          ))}
        </View>
        {picked.length > 1 ? <TextField label="Name (optional)" value={title} onChangeText={setTitle} placeholder="e.g. Holiday plans" /> : null}
        <ErrorText error={start.error} />
        <Button title={picked.length > 1 ? 'Start group chat' : 'Start chat'} onPress={() => start.mutate()} busy={start.isPending} disabled={picked.length === 0} />
        <ThemedText type="small" themeColor="textSecondary">
          Only the people in a chat can read it.
        </ThemedText>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({ chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two } });
