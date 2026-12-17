import { formatAmount, parseQuickEntry, type Visibility } from '@homefarer/shared';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ShareLinkCard } from '@/components/share-link-card';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, ErrorText, Loading, Screen, TextField } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { Household, ItemSource, ListItem, ShoppingList } from '@/lib/api';
import { shortDay, SLOT_LABEL } from '@/lib/dates';
import {
  useAddItem,
  useDeleteItem,
  useDeleteList,
  useIsOnline,
  useList,
  useMe,
  usePendingEdits,
  useSetSharing,
  useTickItem,
} from '@/lib/queries';
import { RequireSession } from '@/lib/session';

export default function ListScreen() {
  return (
    <RequireSession>
      <ListDetail />
    </RequireSession>
  );
}

function ListDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const list = useList(id);
  const me = useMe();

  if (list.isPending) return <Loading />;
  if (!list.data) {
    return (
      <Screen>
        <ErrorText error={list.error ?? 'List not found'} />
      </Screen>
    );
  }

  const open = list.data.items.filter((i) => !i.checked);
  const done = list.data.items.filter((i) => i.checked);
  const household = me.data?.households.find((h) => h.id === list.data.householdId) ?? me.data?.households[0];
  const isOwner = list.data.ownerId === me.data?.user.id;
  const ownHousehold = me.data?.households.find((h) => h.id === list.data.householdId);
  const canManage = isOwner || (list.data.visibility === 'household' && !!ownHousehold && ownHousehold.role !== 'child');

  return (
    <Screen>
      <Stack.Screen options={{ title: list.data.name }} />
      <SyncStatus />
      <AddItem listId={id} />

      <Card style={styles.items}>
        {open.length === 0 ? (
          <ThemedText type="small" themeColor="textSecondary" style={styles.emptyItems}>
            Nothing to get. Add something above.
          </ThemedText>
        ) : (
          open.map((item) => <ItemRow key={item.id} listId={id} item={item} myId={me.data?.user.id ?? null} />)
        )}
      </Card>

      {done.length > 0 ? (
        <>
          <ThemedText type="small" themeColor="textSecondary">
            In the basket ({done.length})
          </ThemedText>
          <Card style={styles.items}>
            {done.map((item) => (
              <ItemRow key={item.id} listId={id} item={item} myId={me.data?.user.id ?? null} />
            ))}
          </Card>
        </>
      ) : null}

      {isOwner && household ? <SharingCard list={list.data} household={household} myId={me.data!.user.id} /> : null}
      {canManage ? <ShareLinkCard type="list" id={id} /> : null}
      {isOwner ? <DeleteList listId={id} /> : null}
    </Screen>
  );
}

function AddItem({ listId }: { listId: string }) {
  const add = useAddItem(listId);
  const [text, setText] = useState('');

  function submit() {
    if (!text.trim()) return;
    // Shows at once and is sent in the background, or later when offline.
    add.add(parseQuickEntry(text));
    setText('');
  }

  return (
    <View style={styles.addRow}>
      <View style={styles.addField}>
        <TextField
          placeholder="Add item, e.g. 2 l milk"
          value={text}
          onChangeText={setText}
          onSubmitEditing={submit}
          submitBehavior="submit"
          returnKeyType="done"
        />
      </View>
      <Button title="Add" onPress={submit} disabled={!text.trim()} />
    </View>
  );
}

function ItemRow({ listId, item, myId }: { listId: string; item: ListItem; myId: string | null }) {
  const theme = useTheme();
  const tick = useTickItem(listId);
  const remove = useDeleteItem(listId);
  const [open, setOpen] = useState(false);
  const amount = formatAmount(item.quantity, item.unit);
  const sources = item.sources ?? [];
  const summary = sourceSummary(sources, myId);

  return (
    <View>
      <View style={styles.itemRow}>
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: item.checked }}
          accessibilityLabel={item.text}
          onPress={() => tick(item)}
          style={styles.itemMain}>
          <View
            style={[
              styles.checkbox,
              { borderColor: item.checked ? theme.tint : theme.textSecondary },
              item.checked && { backgroundColor: theme.tint },
            ]}>
            {item.checked ? <ThemedText style={[styles.tick, { color: theme.onTint }]}>✓</ThemedText> : null}
          </View>
          <ThemedText
            style={[styles.itemText, item.checked && styles.checkedText]}
            themeColor={item.checked ? 'textSecondary' : 'text'}>
            {item.text}
          </ThemedText>
          {amount ? (
            <ThemedText type="small" themeColor="textSecondary">
              {amount}
            </ThemedText>
          ) : null}
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Remove ${item.text}`}
          onPress={() => remove(item.id)}
          hitSlop={8}>
          <ThemedText type="small" themeColor="textSecondary">
            ✕
          </ThemedText>
        </Pressable>
      </View>
      {summary ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          accessibilityLabel={`${open ? 'Hide' : 'Show'} where ${item.text} came from`}
          onPress={() => setOpen(!open)}
          style={styles.sourceToggle}>
          <ThemedText type="small" themeColor="textSecondary" numberOfLines={open ? undefined : 1}>
            {summary} {open ? '▴' : '▾'}
          </ThemedText>
        </Pressable>
      ) : null}
      {open ? (
        <View style={styles.sources}>
          {sources.map((s, i) => (
            <View key={i} style={styles.sourceRow}>
              <View style={styles.flex}>
                <ThemedText type="small">{sourceTitle(s)}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {sourceWho(s, myId)}
                </ThemedText>
              </View>
              <ThemedText type="small" themeColor="textSecondary">
                {formatAmount(s.quantity, s.unit) || 'some'}
              </ThemedText>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function personName(s: ItemSource, myId: string | null): string {
  if (s.addedBy && s.addedBy === myId) return 'you';
  return s.addedByName?.split(' ')[0] ?? 'someone';
}

/** "Curry", "Weekly check-in" or "Typed in": what put this amount on the list. */
function sourceTitle(s: ItemSource): string {
  if (s.source === 'chat') return 'Weekly check-in';
  if (s.source === 'manual') return 'Typed in';
  const title = s.label ?? 'A recipe';
  return s.day ? `${title} · ${shortDay(s.day)}${s.slot ? ` ${SLOT_LABEL[s.slot].toLowerCase()}` : ''}` : title;
}

/** Who asked for it, in the words of how they did. */
function sourceWho(s: ItemSource, myId: string | null): string {
  const who = personName(s, myId);
  if (s.source === 'meal_plan') return `Planned by ${who}`;
  if (s.source === 'chat') return `Asked for by ${who}`;
  return `Added by ${who}`;
}

/** One line under the item, such as "From Curry, Salad · Robin, Sam". */
function sourceSummary(sources: ItemSource[], myId: string | null): string | null {
  if (sources.length === 0) return null;
  // Your own typed-in line needs no explaining.
  if (sources.length === 1 && sources[0]!.source === 'manual' && sources[0]!.addedBy === myId) return null;
  const only = sources.length === 1 ? sources[0]! : null;
  if (only?.source === 'manual') return `Added by ${personName(only, myId)}`;
  const titles = [...new Set(sources.map((s) => (s.source === 'chat' ? 'check-in' : s.source === 'manual' ? 'typed in' : (s.label ?? 'a recipe'))))];
  const people = [...new Set(sources.map((s) => personName(s, myId)))];
  return `From ${titles.join(', ')} · ${people.join(', ')}`;
}

/** Says when edits are waiting for a connection, so nobody wonders why others can't see them. */
function SyncStatus() {
  const online = useIsOnline();
  const pending = usePendingEdits();
  if (online && pending === 0) return null;
  const text = online
    ? 'Saving changes…'
    : pending > 0
      ? `Offline. ${pending} ${pending === 1 ? 'change' : 'changes'} will sync when you're back online.`
      : "Offline. You can keep editing; changes sync when you're back online.";
  return (
    <Card style={styles.banner}>
      <ThemedText type="small">{text}</ThemedText>
    </Card>
  );
}

function SharingCard({ list, household, myId }: { list: ShoppingList; household: Household; myId: string }) {
  const setSharing = useSetSharing(list.id);
  const online = useIsOnline();
  const others = household.members.filter((m) => m.userId !== myId);
  const [picked, setPicked] = useState<string[]>(list.sharedWith);

  function choose(visibility: Visibility, sharedWith: string[] = []) {
    if (!online) return;
    setSharing.mutate({ householdId: household.id, visibility, sharedWith });
  }

  function togglePerson(userId: string) {
    const next = picked.includes(userId) ? picked.filter((p) => p !== userId) : [...picked, userId];
    setPicked(next);
    choose('members', next);
  }

  return (
    <Card>
      <ThemedText type="smallBold">Who can see this list</ThemedText>
      <View style={styles.chips}>
        <Chip label="Only me" selected={list.visibility === 'private'} onPress={() => choose('private')} />
        <Chip
          label={`Everyone in ${household.name}`}
          selected={list.visibility === 'household'}
          onPress={() => choose('household')}
        />
        {others.length > 0 ? (
          <Chip label="Pick people" selected={list.visibility === 'members'} onPress={() => choose('members', picked)} />
        ) : null}
      </View>
      {list.visibility === 'members' ? (
        <View style={styles.chips}>
          {others.map((m) => (
            <Chip key={m.userId} label={m.name} selected={picked.includes(m.userId)} onPress={() => togglePerson(m.userId)} />
          ))}
        </View>
      ) : null}
      <ErrorText error={setSharing.error} />
    </Card>
  );
}

function DeleteList({ listId }: { listId: string }) {
  const remove = useDeleteList();
  const online = useIsOnline();
  const [confirming, setConfirming] = useState(false);
  if (!confirming) {
    return <Button kind="danger" title="Delete list" disabled={!online} onPress={() => setConfirming(true)} />;
  }
  return (
    <Card>
      <ThemedText type="small">Delete this list and all its items? This can't be undone.</ThemedText>
      <View style={styles.addRow}>
        <Button kind="secondary" title="Keep it" onPress={() => setConfirming(false)} style={styles.flex} />
        <Button
          kind="danger"
          title="Delete"
          busy={remove.isPending}
          style={styles.flex}
          onPress={() => remove.mutate(listId, { onSuccess: () => router.replace('/') })}
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  addRow: { flexDirection: 'row', gap: Spacing.two, alignItems: 'flex-end' },
  addField: { flex: 1 },
  items: { gap: 0, paddingVertical: Spacing.one },
  emptyItems: { paddingVertical: Spacing.two },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 44 },
  itemMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingVertical: Spacing.two },
  checkbox: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  tick: { fontSize: 14, lineHeight: 16, fontWeight: 700 },
  itemText: { flex: 1 },
  checkedText: { textDecorationLine: 'line-through' },
  sourceToggle: { paddingLeft: 22 + Spacing.three, paddingBottom: Spacing.two, marginTop: -Spacing.two },
  sources: { paddingLeft: 22 + Spacing.three, paddingBottom: Spacing.two, gap: Spacing.two },
  sourceRow: { flexDirection: 'row', gap: Spacing.two, alignItems: 'flex-start' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  banner: { paddingVertical: Spacing.two },
});
