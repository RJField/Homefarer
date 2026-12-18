import { Link, router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { ChatList } from '@/components/chat-row';
import { CheckinCard } from '@/components/checkin-card';
import { ThemedText } from '@/components/themed-text';
import { Card, ErrorText, Loading, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { ChatSummary } from '@/lib/api';
import { chatTitle } from '@/lib/dates';
import { useArchivedChats, useChats, useMe } from '@/lib/queries';
import { RequireSession } from '@/lib/session';

export default function ChatsScreen() {
  return (
    <RequireSession>
      <Chats />
    </RequireSession>
  );
}

/** Whether a chat's name, people or last message mention what's typed. */
function matches(c: ChatSummary, q: string): boolean {
  const hay = [chatTitle(c), c.lastMessage?.body ?? '', ...c.members.map((m) => m.name)].join(' ').toLowerCase();
  return hay.includes(q.toLowerCase());
}

function Chats() {
  const theme = useTheme();
  const me = useMe();
  const chats = useChats();
  const archived = useArchivedChats('');
  const [q, setQ] = useState('');
  const query = q.trim();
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
  const shown = (chats.data ?? []).filter((c) => !query || matches(c, query));
  const archivedCount = archived.data?.length ?? 0;
  const searchArchive = () =>
    router.push({
      pathname: '/chats/archived',
      params: query ? { q: query } : {},
    });

  return (
    <Screen>
      <ErrorText error={chats.error} />
      {/* Search the chats here, and the archive from the same box; the pencil starts a new chat. */}
      <View style={styles.searchRow}>
        <View
          style={[
            styles.search,
            {
              backgroundColor: theme.backgroundElement,
              borderColor: theme.border,
            },
          ]}>
          <SymbolView name={{ ios: 'magnifyingglass', android: 'search', web: 'search' }} tintColor={theme.textSecondary} size={17} />
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder="Search chats and archive"
            placeholderTextColor={theme.textSecondary}
            accessibilityLabel="Search chats and archive"
            returnKeyType="search"
            onSubmitEditing={() => query && !shown.length && searchArchive()}
            style={[styles.searchInput, { color: theme.text }]}
          />
        </View>
        <Link href="/chats/new" asChild>
          <Pressable accessibilityRole="button" accessibilityLabel="New chat">
            <View style={[styles.compose, { backgroundColor: theme.tint }]}>
              <SymbolView
                name={{
                  ios: 'square.and.pencil',
                  android: 'edit',
                  web: 'edit',
                }}
                tintColor={theme.onTint}
                size={19}
              />
            </View>
          </Pressable>
        </Link>
      </View>
      {query ? null : <CheckinCard />}
      <ChatList chats={shown} />
      {query && !shown.length ? (
        <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
          No chats mention &ldquo;{query}&rdquo;.
        </ThemedText>
      ) : null}
      {query || archivedCount ? (
        <Pressable accessibilityRole="link" onPress={searchArchive} style={styles.archived}>
          <ThemedText type="small" themeColor="textSecondary">
            {query ? `Search the archive for "${query}" ›` : `${archivedCount} archived ${archivedCount === 1 ? 'chat' : 'chats'} ›`}
          </ThemedText>
        </Pressable>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two + 2,
  },
  search: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    paddingHorizontal: 14,
  },
  searchInput: { flex: 1, fontSize: 15, height: 40, outlineWidth: 0, outlineStyle: 'none' } as object,
  compose: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  center: { textAlign: 'center' },
  archived: { alignSelf: 'center', paddingVertical: Spacing.two },
});
