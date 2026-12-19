import { addAmounts, formatAmount, UNITS, type Amount, type Unit, type Visibility } from '@homefarer/shared';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { EntryPrompt, useCheckedAdd } from '@/components/checked-add';
import { ClearPastMeals } from '@/components/clear-past-meals';
import { SettingsSection, ShareLinkCard } from '@/components/share-link-card';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, ErrorText, Loading, Screen, TextField } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { Household, ItemSource, ListItem, ShoppingList } from '@/lib/api';
import { shortDay, SLOT_LABEL } from '@/lib/dates';
import { sinceLabel } from '@/components/shopping-trip-card';
import {
  useArchiveList,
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
      {list.data.archivedAt ? (
        <ArchivedBanner listId={id} archivedAt={list.data.archivedAt} />
      ) : (
        <AddItem listId={id} items={list.data.items} />
      )}

      {open.length > 0 || !list.data.archivedAt ? (
        <Card style={styles.items}>
          {open.length === 0 ? (
            <ThemedText type="small" themeColor="textSecondary" style={styles.emptyItems}>
              Nothing to get. Add something above.
            </ThemedText>
          ) : (
            open.map((item) => <ItemRow key={item.id} listId={id} item={item} myId={me.data?.user.id ?? null} />)
          )}
        </Card>
      ) : null}

      {/* Shows only when meals from before today still have groceries here. */}
      <ClearPastMeals listId={id} />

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
          <ThemedText type="small" themeColor="textSecondary" numberOfLines={1} style={styles.summaryText}>
            {summary}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {open ? '▴' : '▾'}
          </ThemedText>
        </Pressable>
      ) : null}
      {open ? (
        <View style={[styles.sources, { borderLeftColor: theme.textSecondary }]}>
          {groupSources(sources).map((g) => (
            <View key={g.key} style={styles.sourceGroup}>
              <View style={styles.sourceRow}>
                <ThemedText type="small" style={[styles.flex, styles.groupTitle]}>
                  {g.title}
                </ThemedText>
                <ThemedText type="small" style={styles.groupTitle}>
                  {g.total}
                </ThemedText>
              </View>
              {partRows(g.parts, myId).map((row, i) => (
                <View key={i} style={styles.sourceRow}>
                  <ThemedText type="small" themeColor="textSecondary" style={styles.flex}>
                    {row.detail}
                  </ThemedText>
                  {row.amount ? (
                    <ThemedText type="small" themeColor="textSecondary">
                      {row.amount}
                    </ThemedText>
                  ) : null}
                </View>
              ))}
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

/** "Curry", "Weekly check-in", "Asked on Home" or "Typed in": what put this amount on the list. */
function sourceTitle(s: ItemSource): string {
  if (s.source === 'chat') return s.label === 'Home' ? 'Asked on Home' : 'Weekly check-in';
  if (s.source === 'manual') return 'Typed in';
  return s.label ?? 'A recipe';
}

/** When and who, such as "Mon 14 dinner · planned by Sam". */
function sourceDetail(s: ItemSource, myId: string | null): string {
  const who = personName(s, myId);
  const verb = s.source === 'meal_plan' ? 'planned' : s.source === 'chat' ? 'asked for' : 'added';
  const when = s.day ? `${shortDay(s.day)}${s.slot ? ` ${SLOT_LABEL[s.slot].toLowerCase()}` : ''} · ` : '';
  return `${when}${verb} by ${who}`;
}

interface SourceGroup {
  key: string;
  title: string;
  /** What this recipe adds in all, such as "3 tbsp"; empty when the units differ. */
  total: string;
  parts: ItemSource[];
}

/** One group per recipe (or check-in, or typed in), so a recipe planned twice reads as one. */
function groupSources(sources: ItemSource[]): SourceGroup[] {
  const groups = new Map<string, SourceGroup>();
  for (const s of sources) {
    const key = `${s.source === 'meal_plan' ? 'recipe' : s.source}:${s.recipeId ?? s.label ?? ''}`;
    const g = groups.get(key) ?? { key, title: sourceTitle(s), total: '', parts: [] };
    g.parts.push(s);
    groups.set(key, g);
  }
  for (const g of groups.values()) {
    let total: Amount | null = null;
    for (const p of g.parts) {
      const unit = p.unit && p.unit in UNITS ? (p.unit as Unit) : null;
      const amount = p.quantity !== null && unit ? { quantity: p.quantity, unit } : null;
      total = !amount ? null : !total ? amount : addAmounts(total, amount);
      if (!total) break;
    }
    g.total = total ? formatAmount(total.quantity, total.unit) : '';
  }
  return [...groups.values()];
}

/** One line under the item: "From Curry", "2 meals · Curry", "3 recipes · Curry, Salad, Soup". */
/**
 * The lines under a source, one per person and meal. Repeats without an
 * amount ("bananas" asked for twice) become one line, and amounts show only
 * when there are some to show.
 */
function partRows(parts: ItemSource[], myId: string | null): { detail: string; amount: string }[] {
  const rows: { detail: string; amount: string; times: number }[] = [];
  const showAmounts = parts.length > 1 && parts.some((p) => p.quantity !== null);
  for (const p of parts) {
    const detail = sourceDetail(p, myId);
    const amount = showAmounts ? formatAmount(p.quantity, p.unit) : '';
    const same = !amount ? rows.find((r) => r.detail === detail && !r.amount) : undefined;
    if (same) same.times++;
    else rows.push({ detail, amount, times: 1 });
  }
  return rows.map((r) => ({ detail: r.times > 1 ? `${r.detail} (${r.times} times)` : r.detail, amount: r.amount }));
}

/** "you", "you and Sam", "Sam, Alex and you": everyone who added to a line, once each. */
function peopleNames(parts: ItemSource[], myId: string | null): string {
  const names = [...new Set(parts.map((p) => personName(p, myId)))];
  return names.length <= 1 ? (names[0] ?? 'someone') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

function sourceSummary(sources: ItemSource[], myId: string | null): string | null {
  if (sources.length === 0) return null;
  const groups = groupSources(sources);
  if (groups.length === 1) {
    const g = groups[0]!;
    const kind = g.parts[0]!.source;
    // Who added it, the same way for every source: "Added by you", "Weekly check-in · asked for by Sam".
    if (kind === 'manual') return `Added by ${peopleNames(g.parts, myId)}`;
    if (kind === 'chat') return `${g.title} · asked for by ${peopleNames(g.parts, myId)}`;
    const meals = g.parts.filter((p) => p.source === 'meal_plan').length;
    if (meals > 1) return `${meals} meals · ${g.title}`;
    if (kind === 'recipe') return `From ${g.title} · added by ${peopleNames(g.parts, myId)}`;
    return `From ${g.title}`;
  }
  // The count first, so it still shows when the names are cut short.
  const allRecipes = groups.every((g) => g.parts[0]!.source === 'recipe' || g.parts[0]!.source === 'meal_plan');
  return `${groups.length} ${allRecipes ? 'recipes' : 'sources'} · ${groups.map((g) => g.title).join(', ')}`;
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
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 44 },
  itemMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingVertical: Spacing.two },
  checkbox: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  tick: { fontSize: 14, lineHeight: 16, fontWeight: 700 },
  itemText: { flex: 1 },
  checkedText: { textDecorationLine: 'line-through' },
  sourceToggle: {
    flexDirection: 'row',
    gap: Spacing.one,
    paddingLeft: 22 + Spacing.three,
    paddingRight: 24,
    paddingBottom: Spacing.two,
    marginTop: -Spacing.two,
  },
  summaryText: { flexShrink: 1 },
  sources: {
    marginLeft: 22 + Spacing.three,
    marginBottom: Spacing.two,
    paddingLeft: Spacing.three,
    borderLeftWidth: 2,
    gap: Spacing.three,
  },
  sourceGroup: { gap: 2 },
  sourceRow: { flexDirection: 'row', gap: Spacing.two, alignItems: 'flex-start' },
  groupTitle: { fontWeight: 600 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  banner: { paddingVertical: Spacing.two },
});
