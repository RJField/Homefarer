import { cycleSpanLabel, cycleStart, hasCycleSpan, ingredientKey, withoutCycleSpan, type Visibility } from '@homefarer/shared';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { EntryPrompt, useCheckedAdd } from '@/components/checked-add';
import { ClearPastMeals } from '@/components/clear-past-meals';
import { GroupingBar, ItemSheet, LedgerGroup, useListGrouping } from '@/components/list-ledger';
import { RoomTitle } from '@/components/room-header';
import { SettingsSection, ShareLinkCard } from '@/components/share-link-card';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, ErrorText, Loading, Screen, TextField } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import type { Household, ListItem, ShoppingList } from '@/lib/api';
import { today } from '@/lib/dates';
import { groupList, lastTickedFirst, oneRowEach, recipeLines, rowItems, type ListGroup, type ListRow } from '@/lib/list-groups';
import { sinceLabel } from '@/components/shopping-trip-card';
import {
  useArchiveList,
  useDeleteItem,
  useDeleteList,
  useIsOnline,
  useList,
  useMe,
  useMoveItem,
  usePendingEdits,
  useSetAmount,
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

  const myId = me.data?.user.id ?? null;
  const open = list.data.items.filter((i) => !i.checked);
  const done = list.data.items.filter((i) => i.checked);
  const household = me.data?.households.find((h) => h.id === list.data.householdId) ?? me.data?.households[0];
  const isOwner = list.data.ownerId === me.data?.user.id;
  const ownHousehold = me.data?.households.find((h) => h.id === list.data.householdId);
  const canManage = isOwner || (list.data.visibility === 'household' && !!ownHousehold && ownHousehold.role !== 'child');

  return (
    <Screen>
      <ListTitle list={list.data} household={ownHousehold} />
      <SyncStatus />
      {list.data.archivedAt ? (
        <ArchivedBanner listId={id} archivedAt={list.data.archivedAt} />
      ) : (
        <AddItem listId={id} items={list.data.items} />
      )}

      {open.length > 0 || !list.data.archivedAt ? (
        open.length === 0 ? (
          <Card style={styles.items}>
            <ThemedText type="small" themeColor="textSecondary" style={styles.emptyItems}>
              Nothing to get. Add something above.
            </ThemedText>
          </Card>
        ) : (
          <Items listId={id} items={open} household={household} myId={myId} />
        )
      ) : null}

      {list.data.archivedAt ? null : <AtHome list={list.data} />}

      {/* Shows only when meals from before today still have groceries here. */}
      <ClearPastMeals listId={id} />

      {done.length > 0 ? <Basket listId={id} items={done} household={household} myId={myId} /> : null}

      {/* Everything bought: offer to put the list away. */}
      {!list.data.archivedAt && open.length === 0 && done.length > 0 ? <ArchiveList listId={id} /> : null}

      {canManage ? (
        <SettingsSection title="List settings" type="list" id={id}>
          {isOwner && household ? <SharingCard list={list.data} household={household} myId={me.data!.user.id} /> : null}
          <ShareLinkCard type="list" id={id} />
          {isOwner ? <DeleteList listId={id} /> : null}
        </SettingsSection>
      ) : null}
    </Screen>
  );
}

function AddItem({ listId, items }: { listId: string; items: ListItem[] }) {
  // Checked for typos and duplicates, then shown at once and sent in the background, or later when offline.
  const check = useCheckedAdd(listId, items);
  const [text, setText] = useState('');

  function submit() {
    if (!text.trim()) return;
    check.submit(text);
    setText('');
  }

  return (
    <View style={styles.addWrap}>
      <View style={styles.addRow}>
        <View style={styles.addField}>
          <TextField
            placeholder="Add item, e.g. 2 l milk"
            value={text}
            onChangeText={(t) => {
              setText(t);
              if (check.prompt) check.dismiss();
            }}
            onSubmitEditing={submit}
            submitBehavior="submit"
            returnKeyType="done"
          />
        </View>
        <Button title="Add" onPress={submit} disabled={!text.trim()} />
      </View>
      <EntryPrompt check={check} />
    </View>
  );
}

/**
 * The open items, grouped by aisle, recipe or person. The group header says where items came from once, so each row
 * is just an amount and a name. Tapping a name shows its sources and a way to remove it.
 */
function Items({ listId, items, household, myId }: { listId: string; items: ListItem[]; household: Household | undefined; myId: string | null }) {
  const [grouping, setGrouping] = useListGrouping();
  const [onlyMine, setOnlyMine] = useState(false);
  const groups = groupList(items, grouping, myId, onlyMine);
  // How much adding up was done: only worth saying when several recipes share something.
  const rows = grouping === 'aisle' ? groups.flatMap((g) => g.rows) : [];
  const fromRecipes = rows.filter((r) => recipeLines(rowItems(r)) > 0);
  const lines = recipeLines(fromRecipes.flatMap(rowItems));
  return (
    <View style={styles.groups}>
      <GroupingBar grouping={grouping} onGrouping={setGrouping} onlyMine={onlyMine} onOnlyMine={setOnlyMine} />
      {lines > fromRecipes.length ? (
        <ThemedText type="small" themeColor="textSecondary" style={styles.addedUp}>
          {`${lines} recipe lines added up to ${fromRecipes.length} things to buy`}
        </ThemedText>
      ) : null}
      {groups.length === 0 ? (
        <ThemedText type="small" themeColor="textSecondary" style={styles.emptyItems}>
          Nothing on here is yours.
        </ThemedText>
      ) : (
        <Groups listId={listId} groups={groups} household={household} myId={myId} />
      )}
    </View>
  );
}

/** What the coming meals use that was left off, so nobody wonders where the rice went. A tap opens the staples. */
function AtHome({ list }: { list: ShoppingList }) {
  const listed = new Set(list.items.map((i) => ingredientKey(i.text)));
  const names = (list.atHome ?? []).filter((n) => !listed.has(ingredientKey(n)));
  if (names.length === 0) return null;
  return (
    <Pressable accessibilityRole="link" accessibilityHint="Opens your staples" onPress={() => router.push('/staples')}>
      <Card style={styles.banner}>
        <ThemedText type="small">
          <ThemedText type="smallBold">At home: </ThemedText>
          {names.join(', ')}
        </ThemedText>
      </Card>
    </Pressable>
  );
}

/** What's already in the basket, last ticked first, folded away at the end; open it to untick something. */
function Basket({ listId, items, household, myId }: { listId: string; items: ListItem[]; household: Household | undefined; myId: string | null }) {
  const [open, setOpen] = useState(false);
  const group: ListGroup = {
    key: 'basket',
    title: 'In the basket',
    detail: '',
    kind: 'aisle',
    personId: null,
    rows: oneRowEach(lastTickedFirst(items)),
  };
  return (
    <View style={styles.groups}>
      <Groups listId={listId} groups={[group]} household={household} myId={myId} folded={open ? [] : ['basket']} onFold={() => setOpen(!open)} />
    </View>
  );
}

function Groups({
  listId,
  groups,
  household,
  myId,
  folded: foldedFrom,
  onFold,
}: {
  listId: string;
  groups: ListGroup[];
  household: Household | undefined;
  myId: string | null;
  folded?: string[];
  onFold?: (key: string) => void;
}) {
  const tick = useTickItem(listId);
  const remove = useDeleteItem(listId);
  const setAmount = useSetAmount(listId);
  const move = useMoveItem(listId);
  const sharedByAll = useList(listId).data?.visibility === 'household';
  const [folded, setFolded] = useState<string[]>([]);
  const [details, setDetails] = useState<ListRow | null>(null);
  const isFolded = (key: string) => (foldedFrom ?? folded).includes(key);
  return (
    <>
      {groups.map((g) => (
        <LedgerGroup
          key={g.key}
          group={g}
          household={household}
          folded={isFolded(g.key)}
          onFold={() => (onFold ? onFold(g.key) : setFolded(isFolded(g.key) ? folded.filter((k) => k !== g.key) : [...folded, g.key]))}
          onTick={tick}
          onOpen={setDetails}
        />
      ))}
      <ItemSheet
        row={details}
        myId={myId}
        onClose={() => setDetails(null)}
        onRemove={(item) => remove(item.id)}
        onAmount={setAmount}
        onMove={sharedByAll ? move : undefined}
      />
    </>
  );
}

/**
 * The list's name in the header, with the days it's for underneath: "Weekly groceries" over "14–20 Dec · 17 to get".
 * A weekly list named before lists carried their days gets this cycle's.
 */
function ListTitle({ list, household }: { list: ShoppingList; household: Household | undefined }) {
  const name = withoutCycleSpan(list.name);
  const span = hasCycleSpan(list.name)
    ? list.name.slice(name.length + 3)
    : name === 'Weekly groceries' && household && list.visibility === 'household'
      ? cycleSpanLabel(household.planCycle, cycleStart(household.planCycle, today()))
      : '';
  const left = oneRowEach(list.items.filter((i) => !i.checked)).length;
  const subtitle = [span, list.items.length ? `${left} to get` : ''].filter(Boolean).join(' · ');
  return (
    <Stack.Screen
      options={{
        title: list.name,
        headerTitle: () => (
          <RoomTitle room="pantry" subtitle={subtitle}>
            {name}
          </RoomTitle>
        ),
      }}
    />
  );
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

/** Everything on the list is ticked off: archive it, so it leaves the Lists tab but stays as a record. */
function ArchiveList({ listId }: { listId: string }) {
  const archive = useArchiveList();
  const online = useIsOnline();
  return (
    <Card>
      <ThemedText type="smallBold">All done</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        Archive this list to take it off the Lists tab for everyone. It stays in the archive, and you can bring it back.
      </ThemedText>
      <ErrorText error={archive.error} />
      <Button
        kind="secondary"
        title={online ? 'Archive list' : 'Needs a connection'}
        disabled={!online}
        busy={archive.isPending}
        onPress={() => archive.mutate({ id: listId, archived: true }, { onSuccess: () => router.replace('/lists') })}
      />
    </Card>
  );
}

/** Shown on an archived list instead of the add box: when it was put away, and a way to bring it back. */
function ArchivedBanner({ listId, archivedAt }: { listId: string; archivedAt: string }) {
  const restore = useArchiveList();
  const online = useIsOnline();
  return (
    <Card>
      <ThemedText type="small">Archived {sinceLabel(archivedAt)}. Bring it back to add to it or shop from it again.</ThemedText>
      <ErrorText error={restore.error} />
      <Button
        title={online ? 'Bring back' : 'Needs a connection'}
        disabled={!online}
        busy={restore.isPending}
        onPress={() => restore.mutate({ id: listId, archived: false })}
      />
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
          onPress={() => remove.mutate(listId, { onSuccess: () => router.replace('/lists') })}
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  addWrap: { gap: Spacing.two },
  addRow: { flexDirection: 'row', gap: Spacing.two, alignItems: 'flex-end' },
  addField: { flex: 1 },
  items: { gap: 0, paddingVertical: Spacing.one },
  emptyItems: { paddingVertical: Spacing.two },
  groups: { gap: 0 },
  addedUp: { paddingTop: Spacing.two },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  banner: { paddingVertical: Spacing.two },
});
