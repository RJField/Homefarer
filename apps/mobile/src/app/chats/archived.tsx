import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';

import { ThemedText } from '@/components/themed-text';
import { ErrorText, Loading, Screen, TextField } from '@/components/ui';
import { ChatList } from '@/components/chat-row';
import { useArchivedChats } from '@/lib/queries';
import { RequireSession } from '@/lib/session';

export default function ArchivedChatsScreen() {
  return (
    <RequireSession>
      <Archived />
    </RequireSession>
  );
}

/** Finished shopping trips' chats and other archived chats, newest first, with a search. */
function Archived() {
  // Chats' search box sends what was typed there along.
  const start = useLocalSearchParams<{ q?: string }>().q ?? '';
  const [text, setText] = useState(start);
  const [q, setQ] = useState(start);
  // Search once typing pauses, not on every key.
  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 300);
    return () => clearTimeout(t);
  }, [text]);
  const chats = useArchivedChats(q);

  return (
    <Screen>
      <TextField placeholder="Search, e.g. oat milk" accessibilityLabel="Search archived chats" value={text} onChangeText={setText} returnKeyType="search" />
      <ErrorText error={chats.error} />
      {chats.isPending ? <Loading /> : null}
      {chats.data?.length === 0 ? (
        <ThemedText type="small" themeColor="textSecondary">
          {q ? `No archived chats mention "${q}".` : "Nothing archived yet. Each shopping trip's chat lands here when the shopper taps Done."}
        </ThemedText>
      ) : null}
      {chats.data ? <ChatList chats={chats.data} /> : null}
    </Screen>
  );
}
