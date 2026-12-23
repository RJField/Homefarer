import { AISLES, aisleOf, forTripDays, parseQuickEntry, requestedItems, type Aisle } from '@homefarer/shared';
import { useMutation, useQueries, useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Platform, Pressable, StyleSheet, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';

import { useBottomInset } from '@/components/keyboard-space';
import { RaiseDock, useDockSpace } from '@/components/dock-space';
import { ProgressBar } from '@/components/shopping-trip-card';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { AskShopper, TripRequestCard } from '@/components/trip-request-card';
import { Button, Card, Chip, CollapsibleSection, ErrorText, Loading, Screen, TextField } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api, type ChatMessage, type ListItem, type ShoppingList } from '@/lib/api';
import { shortDay } from '@/lib/dates';
import { lastTickedFirst, oneRowEach, rowItems, type ListRow } from '@/lib/list-groups';
import { keys, useAddItem, useChat, useChats, useIsOnline, useMe, useTickItem, useTrip } from '@/lib/queries';
import { RequireSession } from '@/lib/session';

export default function ShoppingTripScreen() {
  return (
    <RequireSession>
      <Trip />
    </RequireSession>
  );
}

type Row = ListRow & { list: ShoppingList };

/** "3 min ago", "1 h ago" */
function ago(iso: string): string {
  const minutes = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  return `${Math.round(minutes / 60)} h ago`;
}

/**
 * The shopper's one list: every item from the lists they picked, by store
 * section, each labelled with the list it came from. Ticks go through the
 * lists themselves, so they work offline and everyone sees them.
 */
function Trip() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useMe();
  const trip = useTrip(id);
  const qc = useQueryClient();
  const online = useIsOnline();
  const lists = useQueries({
    queries: (trip.data?.lists ?? []).map((l) => ({
      queryKey: keys.list(l.id),
      queryFn: () => api.list(l.id),
      refetchInterval: 30_000,
    })),
  });
  // The footer floats above the menu, so the list pads by its height too and its last row can scroll clear of both.
  const [footerHeight, setFooterHeight] = useState(0);
  // Shopping for some days' meals: the other days' lines can be brought back for a look.
  const [allDays, setAllDays] = useState(false);
  const onFooterLayout = useCallback((e: LayoutChangeEvent) => {
    const next = Math.ceil(e.nativeEvent.layout.height);
    setFooterHeight((was) => (was === next ? was : next));
  }, []);
  const finish = useMutation({
    mutationFn: () => api.finishTrip(id),
    onSuccess: (t) => {
      qc.setQueryData(keys.trip(id), t);
      qc.invalidateQueries({ queryKey: keys.trips });
      router.replace({ pathname: '/chats/[id]', params: { id: t.chatId } });
    },
  });

  if (trip.isPending) return <Loading />;
  if (!trip.data) {
    return (
      <Screen>
        <ErrorText error={trip.error ?? 'Trip not found'} />
      </Screen>
    );
  }
  const t = trip.data;
  const myId = me.data?.user.id;
  const mine = t.shopper.userId === myId;
  const over = t.endedAt !== null;
  const names = new Map(me.data?.households.flatMap((h) => h.members.map((m) => [m.userId, m.name] as const)));

  const loaded = lists.map((q) => q.data).filter((l): l is ShoppingList => Boolean(l));
  // One row per thing on each list. What's ticked and what isn't stay apart, so more of something bought earlier shows.
  const rowsOf = (list: ShoppingList, items: ListItem[]): Row[] =>
    [false, true].flatMap((checked) => oneRowEach(lastTickedFirst(items.filter((i) => i.checked === checked))).map((r) => ({ ...r, list })));
  const everything = loaded.flatMap((list) => rowsOf(list, list.items));
  const days = t.days ?? null;
  const forDays = loaded.flatMap((list) => rowsOf(list, list.items.filter((i) => forTripDays(i.sources, days))));
  const rows = allDays ? everything : forDays;
  const otherDays = everything.length - forDays.length;
  const done = rows.filter((r) => r.item.checked).length;
  // Still to get, by store section. What's in the basket folds away at the end, so the list gets shorter as you go.
  const groups = new Map<Aisle, Row[]>();
  for (const r of rows.filter((r) => !r.item.checked)) {
    const aisle = aisleOf(r.item.text, r.item.unit);
    groups.set(aisle, [...(groups.get(aisle) ?? []), r]);
  }
  const basket = rows.filter((r) => r.item.checked).sort((a, b) => (b.item.checkedAt ?? '').localeCompare(a.item.checkedAt ?? ''));
  const many = loaded.length > 1;
  const title = loaded.length === 1 ? loaded[0]!.name : mine ? 'Your shop' : `${t.shopper.name}'s shop`;

  return (
    <View style={styles.flex}>
      <RaiseDock by={footerHeight}>
        <Screen>
          <Stack.Screen options={{ title: over ? 'Shopping trip' : mine ? "You're shopping" : `${t.shopper.name} is shopping` }} />
          <View style={styles.header}>
            <ThemedView type="backgroundSelected" style={styles.pill}>
              <ThemedText type="smallBold">
                {over
                  ? 'This trip is finished'
                  : mine
                    ? t.announce
                      ? "Family can see you're shopping"
                      : 'The family chat shows how far along you are'
                    : `${t.shopper.name} is in the shop now`}
              </ThemedText>
            </ThemedView>
            <ThemedText type="subtitle">{title}</ThemedText>
            <View style={styles.progress}>
              <View style={styles.flex}>
                <ProgressBar done={done} total={rows.length} />
              </View>
              <ThemedText type="smallBold">
                {done} of {rows.length}
              </ThemedText>
            </View>
            {days ? (
              <ThemedText type="small" themeColor="textSecondary">
                For the meals on {days.map(shortDay).join(', ')}, and everything else on the {loaded.length === 1 ? 'list' : 'lists'}.
              </ThemedText>
            ) : null}
            {t.otherLists ? (
              <ThemedText type="small" themeColor="textSecondary">
                And {t.otherLists} of {t.shopper.name}&apos;s own {t.otherLists === 1 ? 'list' : 'lists'}, which only they see.
              </ThemedText>
            ) : null}
          </View>

          {/* Late additions waiting for the shopper: add to the list or say no, without leaving it. */}
          {!over ? t.requests.map((r) => <TripRequestCard key={r.id} request={r} inList />) : null}
          {!over && loaded.length ? <Requests chatId={t.chatId} since={t.startedAt} myId={myId} lists={loaded} rows={rows} /> : null}

          {lists.some((q) => q.isPending) ? <Loading /> : null}
          {rows.length === 0 && lists.every((q) => !q.isPending) ? (
            <ThemedText type="small" themeColor="textSecondary">
              Nothing on these lists yet. Add something below.
            </ThemedText>
          ) : null}
          {rows.length > 0 && groups.size === 0 ? (
            <ThemedText type="smallBold" style={styles.center}>
              Everything&apos;s in the basket.
            </ThemedText>
          ) : null}

          {AISLES.filter((a) => groups.has(a)).map((aisle) => (
            <View key={aisle} style={styles.group}>
              <ThemedText type="smallBold" themeColor="textSecondary" style={styles.aisle}>
                {aisle.toUpperCase()}
              </ThemedText>
              <Card style={styles.items}>
                {groups
                  .get(aisle)!
                  .sort((a, b) => a.item.text.localeCompare(b.item.text))
                  .map((r) => (
                    <ItemRow key={r.item.id} row={r} myId={myId} names={names} showList={many} />
                  ))}
              </Card>
            </View>
          ))}

          {basket.length ? (
            <CollapsibleSection title="In the basket" summary={String(basket.length)}>
              <Card style={styles.items}>
                {basket.map((r) => (
                  <ItemRow key={r.item.id} row={r} myId={myId} names={names} showList={many} />
                ))}
              </Card>
            </CollapsibleSection>
          ) : null}
          {otherDays ? (
            <Pressable accessibilityRole="button" onPress={() => setAllDays((a) => !a)} style={styles.otherDays}>
              <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
                {allDays
                  ? `Showing ${otherDays} ${otherDays === 1 ? 'line' : 'lines'} for other days' meals. Hide them`
                  : `${otherDays} ${otherDays === 1 ? 'line is' : 'lines are'} for other days' meals. Show them`}
              </ThemedText>
            </Pressable>
          ) : null}
          <ErrorText error={finish.error} />
        </Screen>
      </RaiseDock>

      {/* Always in reach while shopping: add something, the chat, and Done. */}
      <TripFooter
        lists={loaded}
        ask={!mine && !over ? { tripId: t.id, shopperName: t.shopper.name } : undefined}
        chatId={t.chatId}
        showDone={mine && !over}
        doneTitle={t.announce ? 'Done, tell the family' : 'Done'}
        finishing={finish.isPending}
        online={online}
        onDone={() => finish.mutate()}
        onLayout={onFooterLayout}
      />
    </View>
  );
}

/** Ids of chat requests the shopper has dealt with on this device, so they don't come back. */
const handled = new Set<string>();

/**
 * New messages in the trip's chat from the rest of the family, on the list
 * itself, with what they seem to ask for as one-tap buttons. The shopper
 * doesn't have to leave the list to see them or remember them.
 */
function Requests({ chatId, since, myId, lists, rows }: { chatId: string; since: string; myId?: string; lists: ShoppingList[]; rows: Row[] }) {
  const chat = useChat(chatId);
  const [, redraw] = useState(0);
  const messages = (chat.data?.messages ?? []).filter(
    (m) => m.authorId && m.authorId !== myId && !m.attachment && m.body && m.createdAt >= since && !handled.has(m.id),
  );
  if (messages.length === 0) return null;
  const onList = new Set(rows.map((r) => r.item.text.toLowerCase()));
  return (
    <>
      {messages.slice(-3).map((m) => (
        <RequestCard
          key={m.id}
          message={m}
          lists={lists}
          onList={onList}
          onDone={() => {
            handled.add(m.id);
            redraw((n) => n + 1);
          }}
          chatId={chatId}
        />
      ))}
    </>
  );
}

function RequestCard({
  message,
  lists,
  onList,
  onDone,
  chatId,
}: {
  message: ChatMessage;
  lists: ShoppingList[];
  onList: Set<string>;
  onDone: () => void;
  chatId: string;
}) {
  const theme = useTheme();
  // Requests go on the first list everyone can see, else the first list.
  const target = lists.find((l) => l.visibility === 'household') ?? lists[0]!;
  const add = useAddItem(target.id);
  const asks = requestedItems(message.body);
  const when = ago(message.createdAt);
  return (
    <Card style={{ backgroundColor: theme.backgroundSelected }}>
      <ThemedText type="small" themeColor="textSecondary">
        {message.authorName ?? 'Someone'}, {when}
      </ThemedText>
      <ThemedText>{message.body}</ThemedText>
      <View style={styles.chips}>
        {asks.map((a) => {
          const there = onList.has(parseQuickEntry(a).text.toLowerCase());
          return (
            <Chip
              key={a}
              role="button"
              label={there ? `✓ ${a}` : `+ ${a}`}
              selected={!there}
              accessibilityLabel={there ? `${a} is on the list` : `Add ${a} to ${target.name}`}
              onPress={() => (there ? undefined : add.add(parseQuickEntry(a)))}
            />
          );
        })}
        <Chip role="button" label="Reply" selected={false} onPress={() => router.push({ pathname: '/chats/[id]', params: { id: chatId } })} />
        <Chip role="button" label="Got it" selected={false} onPress={onDone} />
      </View>
    </Card>
  );
}

function TripFooter({
  lists,
  ask,
  chatId,
  showDone,
  doneTitle,
  finishing,
  online,
  onDone,
  onLayout,
}: {
  lists: ShoppingList[];
  /** Everyone but the shopper asks for things instead of adding them. */
  ask?: { tripId: string; shopperName: string };
  chatId: string;
  showDone: boolean;
  doneTitle: string;
  finishing: boolean;
  online: boolean;
  onDone: () => void;
  onLayout: (e: LayoutChangeEvent) => void;
}) {
  const theme = useTheme();
  const chats = useChats();
  const dock = useDockSpace();
  const bottomInset = useBottomInset();
  const { width } = useWindowDimensions();
  const unread = chats.data?.find((c) => c.id === chatId)?.unread ?? 0;
  // A card floating just above the menu, the same width as it on phones, like the "Back to my list" bar elsewhere.
  // With the menu away (while typing) it sits on the bottom edge, clear of the home bar.
  const bottom = dock || (Platform.OS === 'web' ? 0 : bottomInset);
  return (
    <View pointerEvents="box-none" style={[styles.footerSpot, { bottom }]} onLayout={onLayout}>
      <View style={[styles.footer, { backgroundColor: theme.backgroundElement, borderColor: theme.border, width: Math.min(width - 24, 560) }]}>
        {ask ? <AskShopper {...ask} compact /> : lists.length ? <AddItem lists={lists} /> : null}
        <View style={styles.actions}>
          <Button
            kind="secondary"
            title={unread ? `Chat · ${unread} new` : 'Chat'}
            style={styles.flex}
            onPress={() => router.push({ pathname: '/chats/[id]', params: { id: chatId } })}
          />
          {showDone ? <Button title={doneTitle} style={styles.flex} busy={finishing} disabled={!online} onPress={onDone} /> : null}
        </View>
      </View>
    </View>
  );
}

function ItemRow({ row, myId, names, showList }: { row: Row; myId?: string; names: Map<string, string>; showList: boolean }) {
  const theme = useTheme();
  const { item, list, amount } = row;
  const tick = useTickItem(list.id);
  // Ticked by someone else: say who, so the shopper doesn't look for it twice.
  const by = item.checked && item.checkedBy && item.checkedBy !== myId ? names.get(item.checkedBy) : undefined;
  const detail = [amount, by ? `${by} ticked this${item.checkedAt ? ` ${ago(item.checkedAt)}` : ''}` : null].filter(Boolean).join(' · ');

  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: item.checked }}
      accessibilityLabel={`${item.text}, from ${list.name}`}
      onPress={() => rowItems(row).forEach(tick)}
      style={styles.itemRow}>
      <View style={[styles.checkbox, { borderColor: item.checked ? theme.tint : theme.textSecondary }, item.checked && { backgroundColor: theme.tint }]}>
        {item.checked ? <ThemedText style={[styles.tick, { color: theme.onTint }]}>✓</ThemedText> : null}
      </View>
      <View style={styles.flex}>
        <ThemedText type="smallBold" themeColor={item.checked ? 'textSecondary' : 'text'} style={item.checked && styles.checkedText}>
          {item.text}
        </ThemedText>
        {detail ? (
          <ThemedText type="small" themeColor="textSecondary">
            {detail}
          </ThemedText>
        ) : null}
        {row.detail && !item.checked ? (
          <ThemedText type="small" themeColor="textSecondary" numberOfLines={2} style={styles.neededFor}>
            {row.detail}
          </ThemedText>
        ) : null}
      </View>
      {/* Which list it came from, so the shopper knows whose it is. Only when there's more than one. */}
      {showList ? (
        <ThemedView type="backgroundSelected" style={styles.tag}>
          <ThemedText type="small" numberOfLines={1} style={styles.tagText}>
            {list.name}
          </ThemedText>
        </ThemedView>
      ) : null}
    </Pressable>
  );
}

/** Something spotted in the shop, or asked for on the way: onto one of the trip's lists. */
function AddItem({ lists }: { lists: ShoppingList[] }) {
  const [listId, setListId] = useState(lists[0]!.id);
  const target = lists.find((l) => l.id === listId) ?? lists[0]!;
  const add = useAddItem(target.id);
  const [text, setText] = useState('');
  const submit = () => {
    if (!text.trim()) return;
    add.add(parseQuickEntry(text));
    setText('');
  };
  return (
    <View style={styles.addBox}>
      <View style={styles.addRow}>
        <View style={styles.flex}>
          <TextField placeholder="Add item, e.g. 2 l milk" value={text} onChangeText={setText} onSubmitEditing={submit} submitBehavior="submit" returnKeyType="done" />
        </View>
        <Button kind="secondary" title="Add" onPress={submit} disabled={!text.trim()} />
      </View>
      {lists.length > 1 ? (
        <View style={styles.chips}>
          {lists.map((l) => (
            <Chip key={l.id} label={l.name} selected={l.id === target.id} onPress={() => setListId(l.id)} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: { gap: Spacing.two },
  pill: { alignSelf: 'flex-end', borderRadius: 999, paddingVertical: Spacing.one, paddingHorizontal: Spacing.three },
  progress: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  group: { gap: Spacing.one },
  aisle: { letterSpacing: 0.8, fontSize: 12 },
  items: { gap: 0, paddingVertical: Spacing.one },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingVertical: Spacing.two, minHeight: 52 },
  checkbox: { width: 24, height: 24, borderRadius: 6, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  tick: { fontSize: 15, lineHeight: 17, fontWeight: 700 },
  checkedText: { textDecorationLine: 'line-through' },
  neededFor: { fontSize: 12.5, lineHeight: 17 },
  tag: { borderRadius: 999, paddingVertical: 2, paddingHorizontal: Spacing.two, maxWidth: 120 },
  tagText: { fontSize: 12, fontWeight: 600 },
  addRow: { flexDirection: 'row', gap: Spacing.two, alignItems: 'flex-end' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  actions: { flexDirection: 'row', gap: Spacing.two },
  // The spot's own height is what the list pads by: the card and the gap under it to the menu.
  footerSpot: { position: 'absolute', left: 0, right: 0, paddingBottom: Spacing.two },
  footer: {
    alignSelf: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 24,
    padding: Spacing.three,
    gap: Spacing.two,
    boxShadow: '0 6px 20px rgba(0,0,0,0.28)',
  },
  addBox: { gap: Spacing.two },
  center: { textAlign: 'center' },
  otherDays: { minHeight: 44, justifyContent: 'center' },
});
