import { cycleStart, withCycleSpan } from '@homefarer/shared';
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ProgressBar, sinceLabel } from '@/components/shopping-trip-card';
import { ThemedText } from '@/components/themed-text';
import { TripBanners } from '@/components/trip-banners';
import { AddButton, Button, Card, Chip, ErrorText, Loading, Screen, TextField } from '@/components/ui';
import { visibilityLabel } from '@/components/visibility-label';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { Household, ShoppingListSummary, ShoppingTrip } from '@/lib/api';
import { today } from '@/lib/dates';
import { useArchiveList, useArchivedLists, useCreateList, useIsOnline, useLists, useMe, useTrips } from '@/lib/queries';
import { RequireSession } from '@/lib/session';

export default function ListsScreen() {
  return (
    <RequireSession>
      <Lists />
    </RequireSession>
  );
}

/** Names offered when there are no lists yet, so the tab opens on something to tap rather than an empty page. */
const WEEKLY = 'Weekly groceries';
const STARTERS = [WEEKLY, 'Hardware store', 'Pharmacy'];

/**
 * The Pantry's lists. Each list is a card you open, with what's on it at a glance and a cart button that starts a
 * trip with that list. A trip going on now shows above them. New lists come from the add button, bottom right.
 * A list with everything ticked off can be archived from its card; the archive is linked at the bottom.
 */
function Lists() {
  const lists = useLists();
  const archived = useArchivedLists();
  const archivedCount = archived.data?.length ?? 0;
  const me = useMe();
  const trips = useTrips();
  const household = me.data?.households[0];
  const myId = me.data?.user.id;
  // The sheet's name: null while it's closed.
  const [creating, setCreating] = useState<string | null>(null);

  const live = (trips.data ?? []).filter((t) => t.endedAt === null);
  const myTrip = live.find((t) => t.shopper.userId === myId);
  // A weekly list is named for this cycle's days: "Weekly groceries · 14–20 Dec".
  const openNew = (name = '') =>
    setCreating(name === WEEKLY && household ? withCycleSpan(name, household.planCycle, cycleStart(household.planCycle, today())) : name);

  return (
    <Screen add={<AddButton label="New list" onPress={() => openNew()} />}>
      {household ? null : me.isSuccess ? (
        <Card>
          <ThemedText type="smallBold">Set up your household</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Create a household to share lists with your family. Your own lists stay private either way.
          </ThemedText>
          <Button kind="secondary" title="Set up household" onPress={() => router.push('/household')} />
        </Card>
      ) : null}

      {household ? <TripBanners /> : null}

      {lists.isPending ? <Loading /> : null}
      {lists.data ? null : <ErrorText error={lists.error} />}
      {lists.data?.length === 0 ? (
        <Card>
          <ThemedText type="smallBold">Start a list</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {household ? `Shared lists fill up as everyone in ${household.name} adds to them.` : 'Pick one to start with, or name your own.'}
          </ThemedText>
          <View style={styles.chips}>
            {STARTERS.map((name) => (
              <Chip key={name} role="button" label={name} selected={false} onPress={() => openNew(name)} />
            ))}
          </View>
        </Card>
      ) : null}
      {lists.data?.map((list) => (
        <ListCard
          key={list.id}
          list={list}
          myId={myId}
          household={household}
          trip={live.find((t) => t.lists.some((l) => l.id === list.id))}
          canShop={Boolean(household) && !myTrip && (list.householdId === household?.id || (list.householdId === null && list.ownerId === myId))}
        />
      ))}

      {archivedCount > 0 ? (
        <Pressable accessibilityRole="link" onPress={() => router.push('/lists/archived')} style={styles.archived}>
          <ThemedText type="small" themeColor="textSecondary">
            {archivedCount} archived {archivedCount === 1 ? 'list' : 'lists'} ›
          </ThemedText>
        </Pressable>
      ) : null}

      <NewListSheet
        name={creating}
        onClose={() => setCreating(null)}
        householdId={household?.id ?? null}
        householdName={household?.name}
      />
    </Screen>
  );
}

/** "Milk, Eggs, Spinach +26" */
function previewLine(list: ShoppingListSummary): string {
  const shown = list.preview ?? [];
  if (!shown.length) return '';
  const more = list.openItems - shown.length;
  return `${shown.join(', ')}${more > 0 ? ` +${more}` : ''}`;
}

/**
 * One list: tap anywhere to open it. Its name, who it's shared with, the first few things on it and who added
 * the latest. With things ticked off, a bar shows how far along it is. The cart button starts a trip with this list.
 * Once everything on it is ticked off, an Archive button puts it away.
 */
function ListCard({
  list,
  myId,
  household,
  trip,
  canShop,
}: {
  list: ShoppingListSummary;
  myId?: string;
  household?: Household;
  trip?: ShoppingTrip;
  canShop: boolean;
}) {
  const theme = useTheme();
  const sharing = list.ownerId === myId ? visibilityLabel(list.visibility, household?.name) : 'Shared with you';
  const preview = previewLine(list);
  const checked = list.checkedItems ?? 0;
  const total = list.openItems + checked;
  const who = list.lastAdded ? `${list.lastAdded.name || 'Someone'} added ${sinceLabel(list.lastAdded.at)}` : '';
  const shopper = trip ? (trip.shopper.userId === myId ? "You're shopping" : `${trip.shopper.name} is shopping`) : null;
  const count = list.openItems === 0 ? 'All done' : `${list.openItems} to get`;
  const archive = useArchiveList();
  const online = useIsOnline();
  // Done means something was bought: an empty new list isn't offered for the archive. Not mid-trip either.
  const canArchive = list.openItems === 0 && checked > 0 && !trip;

  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${list.name}, ${sharing}, ${count}${preview ? `: ${preview}` : ''}`}
      onPress={() => router.push({ pathname: '/lists/[id]', params: { id: list.id } })}
      style={({ pressed }) => [styles.card, { backgroundColor: theme.backgroundElement, opacity: pressed ? 0.85 : 1 }]}>
      <View style={styles.top}>
        <View style={styles.titles}>
          <ThemedText type="smallBold" style={styles.name} numberOfLines={1}>
            {list.name}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
            {sharing}
          </ThemedText>
        </View>
        <ThemedText style={[styles.chevron, { color: theme.textSecondary }]} importantForAccessibility="no">
          ›
        </ThemedText>
      </View>

      {preview ? (
        <ThemedText type="small" numberOfLines={2}>
          {preview}
        </ThemedText>
      ) : null}

      {checked > 0 && total > 0 ? (
        <View style={styles.progress}>
          <View style={styles.flex}>
            <ProgressBar done={checked} total={total} />
          </View>
          <ThemedText type="small" themeColor="textSecondary">
            {checked} of {total}
          </ThemedText>
        </View>
      ) : null}

      <View style={styles.footer}>
        <View style={styles.flex}>
          <ThemedText type="smallBold">{count}</ThemedText>
          {shopper || who ? (
            <ThemedText type="small" themeColor={shopper ? 'tint' : 'textSecondary'} numberOfLines={1}>
              {shopper ?? who}
            </ThemedText>
          ) : null}
        </View>
        {/* A list someone is already shopping for is followed from the banner above instead. */}
        {canShop && !trip && list.openItems > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Go shopping with ${list.name}`}
            hitSlop={6}
            onPress={() => router.push({ pathname: '/shop', params: { list: list.id } })}
            style={({ pressed }) => [styles.cart, { backgroundColor: theme.backgroundSelected, borderColor: theme.tint, opacity: pressed ? 0.8 : 1 }]}>
            <SymbolView name={{ ios: 'cart', android: 'shopping_cart', web: 'shopping_cart' }} tintColor={theme.tint} size={20} />
            <ThemedText type="smallBold" themeColor="tint">
              Shop
            </ThemedText>
          </Pressable>
        ) : null}
        {canArchive ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Archive ${list.name}`}
            accessibilityState={{ disabled: !online || archive.isPending }}
            disabled={!online || archive.isPending}
            hitSlop={6}
            onPress={() => archive.mutate({ id: list.id, archived: true })}
            style={({ pressed }) => [
              styles.cart,
              { backgroundColor: theme.backgroundSelected, borderColor: theme.border, opacity: !online ? 0.5 : pressed ? 0.8 : 1 },
            ]}>
            <SymbolView name={{ ios: 'archivebox', android: 'archive', web: 'archive' }} tintColor={theme.text} size={20} />
            <ThemedText type="smallBold">{archive.isPending ? 'Archiving…' : 'Archive'}</ThemedText>
          </Pressable>
        ) : null}
      </View>
    </Pressable>
  );
}

/** Making a list: a sheet from the add button, so the form isn't on the page all the time. */
function NewListSheet({
  name: initial,
  onClose,
  householdId,
  householdName,
}: {
  name: string | null;
  onClose: () => void;
  householdId: string | null;
  householdName?: string;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const create = useCreateList();
  const online = useIsOnline();
  const [name, setName] = useState('');
  const [shared, setShared] = useState(true);
  const [opened, setOpened] = useState<string | null>(null);
  // Each time the sheet opens, start from the name it was opened with.
  if (initial !== opened) {
    setOpened(initial);
    if (initial !== null) {
      setName(initial);
      create.reset();
    }
  }

  function submit() {
    if (!name.trim() || !online) return;
    const share = shared && householdId !== null;
    create.mutate(
      {
        name: name.trim(),
        kind: share ? 'household' : 'personal',
        householdId,
        visibility: share ? 'household' : 'private',
      },
      {
        onSuccess: (list) => {
          onClose();
          router.push({ pathname: '/lists/[id]', params: { id: list.id } });
        },
      },
    );
  }

  return (
    <Modal visible={initial !== null} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable accessibilityLabel="Close" onPress={onClose} style={styles.scrim} />
      <View pointerEvents="box-none" style={styles.anchor}>
        <View
          accessibilityViewIsModal
          style={[styles.sheet, { backgroundColor: theme.background, borderColor: theme.border, paddingBottom: insets.bottom + Spacing.three }]}>
          <ThemedText type="subtitle" style={styles.sheetTitle} accessibilityRole="header">
            New list
          </ThemedText>
          <TextField
            placeholder="e.g. Weekly groceries"
            value={name}
            onChangeText={setName}
            onSubmitEditing={submit}
            autoFocus
            accessibilityLabel="List name"
          />
          {householdId ? (
            <View style={styles.chips}>
              <Chip label={`Share with ${householdName ?? 'household'}`} selected={shared} onPress={() => setShared(true)} />
              <Chip label="Just me" selected={!shared} onPress={() => setShared(false)} />
            </View>
          ) : null}
          <ErrorText error={create.error} />
          <View style={styles.sheetButtons}>
            <Button kind="secondary" title="Cancel" onPress={onClose} style={styles.flex} />
            <Button
              title={online ? 'Create list' : 'Needs a connection'}
              onPress={submit}
              busy={create.isPending}
              disabled={!name.trim() || !online}
              style={styles.flex}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.two },
  top: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  titles: { flex: 1, minWidth: 0 },
  footer: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, marginTop: Spacing.half },
  name: { fontSize: 17, lineHeight: 22 },
  chevron: { fontSize: 24, lineHeight: 26, width: 14, textAlign: 'right' },
  cart: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one + 2,
    minHeight: 40,
    paddingHorizontal: Spacing.two + 4,
    borderRadius: 20,
    borderWidth: 1,
  },
  progress: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  archived: { alignSelf: 'center', paddingVertical: Spacing.two },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  scrim: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(0,0,0,0.45)' },
  anchor: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  sheet: {
    width: '100%',
    maxWidth: 520,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    padding: Spacing.three,
    gap: Spacing.three,
  },
  sheetTitle: { fontSize: 22, lineHeight: 28 },
  sheetButtons: { flexDirection: 'row', gap: Spacing.two },
});
