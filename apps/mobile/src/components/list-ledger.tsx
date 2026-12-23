import AsyncStorage from '@react-native-async-storage/async-storage';
import { AISLES, formatAmount, parseAmount, type Aisle, type Amount } from '@homefarer/shared';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AvatarStack } from '@/components/avatar-stack';
import { ThemedText } from '@/components/themed-text';
import { Button, Chip, TextField } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useRoomColors, useTheme } from '@/hooks/use-theme';
import type { Household, ListItem } from '@/lib/api';
import { aisleFor, changedBy, GROUPINGS, groupSources, partRows, rowItems, type ListGroup, type ListGrouping, type ListRow } from '@/lib/list-groups';
import { peopleOn } from '@/lib/people';

const GROUPING_KEY = 'list-grouping';

/** How lists are grouped on this device: kept between visits, the same for every list. */
export function useListGrouping(): [ListGrouping, (g: ListGrouping) => void] {
  const [grouping, setGrouping] = useState<ListGrouping>('aisle');
  useEffect(() => {
    AsyncStorage.getItem(GROUPING_KEY)
      .then((v) => {
        if (v === 'aisle' || v === 'recipe' || v === 'person') setGrouping(v);
      })
      .catch(() => undefined);
  }, []);
  return [
    grouping,
    (g) => {
      setGrouping(g);
      AsyncStorage.setItem(GROUPING_KEY, g).catch(() => undefined);
    },
  ];
}

/** Aisle, Recipe or Person, then an "Only mine" chip. */
export function GroupingBar({
  grouping,
  onGrouping,
  onlyMine,
  onOnlyMine,
}: {
  grouping: ListGrouping;
  onGrouping: (g: ListGrouping) => void;
  onlyMine: boolean;
  onOnlyMine: (on: boolean) => void;
}) {
  const theme = useTheme();
  return (
    <View style={styles.bar}>
      <View accessibilityRole="radiogroup" accessibilityLabel="Group by" style={[styles.seg, { backgroundColor: theme.backgroundSelected }]}>
        {GROUPINGS.map((g) => {
          const on = g.id === grouping;
          return (
            <Pressable
              key={g.id}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`Group by ${g.label.toLowerCase()}`}
              onPress={() => onGrouping(g.id)}
              style={[styles.segItem, on && [styles.segOn, { backgroundColor: theme.backgroundElement }]]}>
              <ThemedText type={on ? 'smallBold' : 'small'} themeColor={on ? 'text' : 'textSecondary'}>
                {g.label}
              </ThemedText>
            </Pressable>
          );
        })}
      </View>
      <Chip label="Only mine" role="checkbox" selected={onlyMine} onPress={() => onOnlyMine(!onlyMine)} />
    </View>
  );
}

/**
 * A group's header and its rows. By aisle it's a quiet label; by recipe or person the header names the meal, the ask
 * or the person once, with the day and who planned it, and the rows sit indented under it.
 */
export function LedgerGroup({
  group,
  household,
  folded,
  onFold,
  onTick,
  onOpen,
}: {
  group: ListGroup;
  household: Household | undefined;
  folded: boolean;
  onFold: () => void;
  onTick: (item: ListItem) => void;
  onOpen: (row: ListRow) => void;
}) {
  const theme = useTheme();
  const rooms = useRoomColors();
  const label = `${group.title}${group.detail ? `, ${group.detail}` : ''}, ${group.rows.length} ${group.rows.length === 1 ? 'item' : 'items'}`;

  if (group.kind === 'aisle') {
    return (
      <View>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: !folded }}
          accessibilityLabel={label}
          onPress={onFold}
          style={styles.aisleHeader}>
          <ThemedText type="smallBold" themeColor="textSecondary" style={styles.aisle}>
            {group.title.toUpperCase()}
          </ThemedText>
          <ThemedText type="smallBold" themeColor="textSecondary" style={[styles.aisle, styles.aisleCount]}>
            {folded ? `${group.rows.length} ›` : group.rows.length}
          </ThemedText>
        </Pressable>
        {folded ? null : <Rows rows={group.rows} household={household} indent={false} onTick={onTick} onOpen={onOpen} />}
      </View>
    );
  }

  const person = group.personId ? peopleOn(household, [group.personId]) : [];
  const marker =
    person.length > 0 ? (
      <AvatarStack people={person} size={24} />
    ) : (
      <View
        style={[
          styles.dot,
          { backgroundColor: group.kind === 'ask' ? rooms.living : group.kind === 'added' ? theme.textSecondary : rooms.kitchen },
        ]}
      />
    );

  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: !folded }}
        accessibilityLabel={label}
        onPress={onFold}
        style={styles.header}>
        <View style={styles.marker}>{marker}</View>
        <View style={styles.flex}>
          <ThemedText type="smallBold" numberOfLines={1}>
            {group.title}
          </ThemedText>
          {group.detail ? (
            <ThemedText type="small" themeColor="textSecondary" numberOfLines={1} style={styles.detail}>
              {group.detail}
            </ThemedText>
          ) : null}
        </View>
        <View style={[styles.count, { backgroundColor: theme.backgroundSelected }]}>
          <ThemedText type="smallBold" themeColor="textSecondary" style={styles.countText}>
            {group.rows.length}
          </ThemedText>
        </View>
        <ThemedText type="smallBold" themeColor="textSecondary" style={[styles.chevron, { transform: [{ rotate: folded ? '0deg' : '90deg' }] }]}>
          ›
        </ThemedText>
      </Pressable>
      {folded ? null : <Rows rows={group.rows} household={household} indent onTick={onTick} onOpen={onOpen} />}
    </View>
  );
}

function Rows({
  rows,
  household,
  indent,
  onTick,
  onOpen,
}: {
  rows: ListRow[];
  household: Household | undefined;
  indent: boolean;
  onTick: (item: ListItem) => void;
  onOpen: (row: ListRow) => void;
}) {
  const theme = useTheme();
  return (
    <View style={[styles.rows, { borderTopColor: theme.border }, indent && styles.indent]}>
      {rows.map((r) => (
        <LedgerRow key={r.item.id} row={r} household={household} onTick={onTick} onOpen={onOpen} />
      ))}
    </View>
  );
}

/** One line: a box to tick, the amount in a fixed column, then the name and what it's for. Tapping the name shows more. */
export function LedgerRow({
  row,
  household,
  onTick,
  onOpen,
}: {
  row: ListRow;
  household: Household | undefined;
  onTick: (item: ListItem) => void;
  onOpen: (row: ListRow) => void;
}) {
  const theme = useTheme();
  const { item, amount } = row;
  const people = peopleOn(household, row.people);
  return (
    <View style={[styles.row, { borderBottomColor: theme.border }]}>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: item.checked }}
        accessibilityLabel={[amount, item.text].filter(Boolean).join(' ')}
        onPress={() => rowItems(row).forEach(onTick)}
        hitSlop={6}
        style={styles.tickArea}>
        <View
          style={[
            styles.checkbox,
            { borderColor: item.checked ? theme.tint : theme.textSecondary },
            item.checked && { backgroundColor: theme.tint },
          ]}>
          {item.checked ? <ThemedText style={[styles.tick, { color: theme.onTint }]}>✓</ThemedText> : null}
        </View>
        <ThemedText
          type="smallBold"
          numberOfLines={row.also ? 2 : 1}
          style={[styles.amount, { color: item.checked ? theme.textSecondary : theme.tint }]}>
          {amount}
        </ThemedText>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${item.text}: details`}
        onPress={() => onOpen(row)}
        style={styles.nameArea}>
        <View style={styles.flex}>
          <ThemedText style={[styles.name, item.checked && styles.checked]} themeColor={item.checked ? 'textSecondary' : 'text'}>
            {item.text}
          </ThemedText>
          {row.detail ? (
            <ThemedText type="small" themeColor="textSecondary" numberOfLines={2} style={styles.detail}>
              {row.detail}
            </ThemedText>
          ) : null}
        </View>
        {people.length > 0 ? <AvatarStack people={people} size={22} /> : null}
      </Pressable>
    </View>
  );
}

/** One line's amount, to change by typing: "500 g", "2 cans". The button shows once it's a different amount. */
function AmountField({ item, onSet }: { item: ListItem; onSet: (amount: Amount) => void }) {
  const now = formatAmount(item.quantity, item.unit);
  const [text, setText] = useState(now);
  const amount = parseAmount(text);
  const changed = text.trim() !== now;
  const save = () => {
    if (amount && changed) onSet(amount);
  };
  return (
    <View style={styles.amountEdit}>
      <View style={styles.amountRow}>
        <View style={styles.flex}>
          <TextField label="How much to buy" placeholder="500 g, 2 cans or 3" value={text} onChangeText={setText} onSubmitEditing={save} returnKeyType="done" />
        </View>
        {changed ? <Button title="Save" onPress={save} disabled={!amount} /> : null}
      </View>
      {changed && text.trim() && !amount ? (
        <ThemedText type="small" themeColor="textSecondary">
          Write a number and a unit, like 500 g, 2 cans or 3.
        </ThemedText>
      ) : null}
    </View>
  );
}

/** Which aisle it's in, and the others to move it to. */
function AislePicker({ item, onMove }: { item: ListItem; onMove: (aisle: Aisle) => void }) {
  const [open, setOpen] = useState(false);
  const aisle = aisleFor(item);
  return (
    <View style={styles.amountEdit}>
      <View style={[styles.amountRow, styles.middle]}>
        <ThemedText type="small" style={styles.flex}>
          Aisle: <ThemedText type="smallBold">{aisle}</ThemedText>
        </ThemedText>
        <Button kind="secondary" title={open ? 'Leave it' : 'Move'} onPress={() => setOpen(!open)} />
      </View>
      {open ? (
        <>
          <View style={styles.aisles}>
            {AISLES.map((a) => (
              <Chip
                key={a}
                label={a}
                selected={a === aisle}
                onPress={() => {
                  setOpen(false);
                  if (a !== aisle) onMove(a);
                }}
              />
            ))}
          </View>
          <ThemedText type="small" themeColor="textSecondary">
            Remembered for all your household&apos;s lists.
          </ThemedText>
        </>
      ) : null}
    </View>
  );
}

/** Tapping an item: how much to buy, what put it on the list, each meal or ask with its share, its aisle, and a way to take it off. */
export function ItemSheet({
  row,
  myId,
  onClose,
  onRemove,
  onAmount,
  onMove,
}: {
  row: ListRow | null;
  myId: string | null;
  onClose: () => void;
  onRemove: (item: ListItem) => void;
  onAmount: (item: ListItem, amount: Amount) => void;
  /** Left out for lists the household doesn't share, where a move isn't remembered. */
  onMove?: (item: ListItem, aisle: Aisle) => void;
}) {
  const theme = useTheme();
  const rooms = useRoomColors();
  const insets = useSafeAreaInsets();
  const item = row?.item ?? null;
  const sources = row ? rowItems(row).flatMap((i) => i.sources ?? []) : [];
  const groups = groupSources(sources);
  const changed = row ? changedBy(rowItems(row)) : '';
  // The whole amount, whichever share of it the tapped row showed.
  const amount = row ? rowItems(row).map((i) => formatAmount(i.quantity, i.unit)).filter(Boolean).join(' + ') : '';

  return (
    <Modal visible={!!item} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable accessibilityLabel="Close" onPress={onClose} style={styles.scrim} />
      {/* A sheet is a window of its own, so on phones it has to make room for the keyboard itself. */}
      <KeyboardAvoidingView pointerEvents="box-none" behavior={Platform.OS === 'web' ? undefined : 'padding'} style={styles.anchor}>
        {row && item ? (
          <View
            accessibilityViewIsModal
            style={[
              styles.sheet,
              { backgroundColor: theme.backgroundElement, borderColor: theme.border, paddingBottom: insets.bottom + Spacing.three },
            ]}>
            <View style={styles.sheetTitle}>
              <ThemedText type="subtitle" style={[styles.flex, styles.sheetName]} accessibilityRole="header">
                {item.text}
              </ThemedText>
              {amount ? (
                <ThemedText type="smallBold" style={{ color: theme.tint }}>
                  {amount}
                </ThemedText>
              ) : null}
            </View>
            <ScrollView style={styles.sheetScroll} keyboardShouldPersistTaps="handled">
              {item.checked
                ? null
                : rowItems(row).map((i) => (
                    <AmountField
                      key={i.id}
                      item={i}
                      onSet={(a) => {
                        onAmount(i, a);
                        onClose();
                      }}
                    />
                  ))}
              {groups.length === 0 ? (
                <ThemedText type="small" themeColor="textSecondary">
                  Typed into the list.
                </ThemedText>
              ) : (
                <>
                  <ThemedText type="smallBold" themeColor="textSecondary" style={styles.aisle}>
                    {groups.length === 1 ? 'ON THE LIST FOR' : `FOR ${groups.length} THINGS`}
                  </ThemedText>
                  {groups.map((g) => {
                    const kind = g.parts[0]!.source;
                    const dot = kind === 'chat' ? rooms.living : kind === 'manual' ? theme.textSecondary : rooms.kitchen;
                    return (
                      <View key={g.key} style={[styles.source, { borderBottomColor: theme.border }]}>
                        <View style={[styles.dot, styles.sourceDot, { backgroundColor: dot }]} />
                        <View style={styles.flex}>
                          <View style={styles.sourceTop}>
                            <ThemedText type="smallBold" style={styles.flex}>
                              {g.title}
                            </ThemedText>
                            {g.total ? (
                              <ThemedText type="small" themeColor="textSecondary">
                                {g.total}
                              </ThemedText>
                            ) : null}
                          </View>
                          {partRows(g.parts, myId).map((r, i) => (
                            <View key={i} style={styles.sourceTop}>
                              <ThemedText type="small" themeColor="textSecondary" style={styles.flex}>
                                {r.detail}
                              </ThemedText>
                              {r.amount ? (
                                <ThemedText type="small" themeColor="textSecondary">
                                  {r.amount}
                                </ThemedText>
                              ) : null}
                            </View>
                          ))}
                        </View>
                      </View>
                    );
                  })}
                </>
              )}
              {changed ? (
                <ThemedText type="small" themeColor="textSecondary" style={styles.changed}>
                  Changed: {changed}. It stays when another meal adds to this.
                </ThemedText>
              ) : null}
              {onMove && !item.checked ? (
                <AislePicker
                  item={item}
                  onMove={(a) => {
                    onMove(item, a);
                    onClose();
                  }}
                />
              ) : null}
            </ScrollView>
            <View style={styles.sheetButtons}>
              <Button kind="secondary" title="Close" onPress={onClose} style={styles.flex} />
              <Button
                kind="danger"
                title="Remove"
                style={styles.flex}
                onPress={() => {
                  rowItems(row).forEach(onRemove);
                  onClose();
                }}
              />
            </View>
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </Modal>
  );
}

const AMOUNT_WIDTH = 72;

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  seg: { flex: 1, flexDirection: 'row', borderRadius: 12, padding: 3 },
  segItem: { flex: 1, alignItems: 'center', paddingVertical: 6, borderRadius: 9 },
  segOn: { boxShadow: '0 1px 3px rgba(0,0,0,0.2)' },
  aisleHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingTop: Spacing.two, paddingBottom: Spacing.one, paddingHorizontal: 2 },
  aisle: { fontSize: 12, letterSpacing: 0.9 },
  aisleCount: { opacity: 0.75 },
  header: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingTop: Spacing.three, paddingBottom: Spacing.one },
  marker: { width: 24, alignItems: 'center' },
  dot: { width: 10, height: 10, borderRadius: 5 },
  detail: { fontSize: 12.5, lineHeight: 17 },
  count: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 1 },
  countText: { fontSize: 12, lineHeight: 18 },
  chevron: { width: 16, textAlign: 'center', fontSize: 18 },
  rows: { borderTopWidth: StyleSheet.hairlineWidth },
  indent: { marginLeft: 24 + Spacing.two },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 44, borderBottomWidth: StyleSheet.hairlineWidth },
  tickArea: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingVertical: Spacing.two, paddingLeft: 2 },
  checkbox: { width: 20, height: 20, borderRadius: 6, borderWidth: 1.8, alignItems: 'center', justifyContent: 'center' },
  tick: { fontSize: 13, lineHeight: 15, fontWeight: 700 },
  amount: { width: AMOUNT_WIDTH, textAlign: 'right', fontVariant: ['tabular-nums'] },
  nameArea: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingVertical: Spacing.two, paddingLeft: Spacing.three },
  name: { fontSize: 15.5, lineHeight: 21 },
  checked: { textDecorationLine: 'line-through' },
  scrim: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(0,0,0,0.45)' },
  anchor: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  sheet: {
    width: '100%',
    maxWidth: 520,
    maxHeight: '80%',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  sheetTitle: { flexDirection: 'row', alignItems: 'baseline', gap: Spacing.two },
  sheetName: { fontSize: 22, lineHeight: 28 },
  amountEdit: { gap: Spacing.one, paddingVertical: Spacing.two },
  amountRow: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.two },
  middle: { alignItems: 'center' },
  aisles: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  changed: { paddingTop: Spacing.two },
  sheetScroll: { flexGrow: 0 },
  source: { flexDirection: 'row', gap: Spacing.two, paddingVertical: Spacing.two, borderBottomWidth: StyleSheet.hairlineWidth },
  sourceDot: { marginTop: 5 },
  sourceTop: { flexDirection: 'row', gap: Spacing.two },
  sheetButtons: { flexDirection: 'row', gap: Spacing.two, marginTop: Spacing.one },
});
