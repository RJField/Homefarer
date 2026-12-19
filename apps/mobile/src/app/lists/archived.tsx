import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { sinceLabel } from '@/components/shopping-trip-card';
import { ThemedText } from '@/components/themed-text';
import { ErrorText, Loading, Screen } from '@/components/ui';
import { visibilityLabel } from '@/components/visibility-label';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { ShoppingListSummary } from '@/lib/api';
import { useArchiveList, useArchivedLists, useIsOnline, useMe } from '@/lib/queries';
import { RequireSession } from '@/lib/session';

export default function ArchivedListsScreen() {
  return (
    <RequireSession>
      <Archived />
    </RequireSession>
  );
}

/** Lists put away once they were done, most recently archived first. Each opens to what was on it, and can come back. */
function Archived() {
  const lists = useArchivedLists();
  const me = useMe();
  const household = me.data?.households[0];

  return (
    <Screen>
      <ErrorText error={lists.error} />
      {lists.isPending ? <Loading /> : null}
      {lists.data?.length === 0 ? (
        <ThemedText type="small" themeColor="textSecondary">
          Nothing archived yet. Once everything on a list is ticked off, its card offers to archive it.
        </ThemedText>
      ) : null}
      {lists.data?.map((list) => (
        <ArchivedCard
          key={list.id}
          list={list}
          sharing={list.ownerId === me.data?.user.id ? visibilityLabel(list.visibility, household?.name) : 'Shared with you'}
        />
      ))}
    </Screen>
  );
}

function ArchivedCard({ list, sharing }: { list: ShoppingListSummary; sharing: string }) {
  const theme = useTheme();
  const restore = useArchiveList();
  const online = useIsOnline();
  const total = list.openItems + (list.checkedItems ?? 0);
  const when = list.archivedAt ? `Archived ${sinceLabel(list.archivedAt)}` : 'Archived';
  const detail = `${when} · ${total} ${total === 1 ? 'item' : 'items'}`;

  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${list.name}, ${sharing}, ${detail}`}
      onPress={() => router.push({ pathname: '/lists/[id]', params: { id: list.id } })}
      style={({ pressed }) => [styles.card, { backgroundColor: theme.backgroundElement, opacity: pressed ? 0.85 : 1 }]}>
      <View style={styles.titles}>
        <ThemedText type="smallBold" style={styles.name} numberOfLines={1}>
          {list.name}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
          {sharing}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
          {detail}
        </ThemedText>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Bring back ${list.name}`}
        accessibilityState={{ disabled: !online || restore.isPending }}
        disabled={!online || restore.isPending}
        hitSlop={6}
        onPress={() => restore.mutate({ id: list.id, archived: false })}
        style={({ pressed }) => [
          styles.restore,
          { backgroundColor: theme.backgroundSelected, borderColor: theme.tint, opacity: !online ? 0.5 : pressed ? 0.8 : 1 },
        ]}>
        <ThemedText type="smallBold" themeColor="tint">
          {restore.isPending ? 'Bringing back…' : 'Bring back'}
        </ThemedText>
      </Pressable>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { padding: Spacing.three, borderRadius: Spacing.three, flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  titles: { flex: 1, minWidth: 0, gap: 2 },
  name: { fontSize: 17, lineHeight: 22 },
  restore: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: Spacing.two + 4,
    borderRadius: 20,
    borderWidth: 1,
  },
});
