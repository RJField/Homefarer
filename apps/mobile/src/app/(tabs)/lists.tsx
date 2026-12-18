import { daysLeft, USE_SOON_DAYS } from '@homefarer/shared';
import { Link } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ShoppingCard } from '@/components/shopping-card';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, ErrorText, Loading, Screen, TextField } from '@/components/ui';
import { visibilityLabel } from '@/components/visibility-label';
import { Spacing } from '@/constants/theme';
import { today } from '@/lib/dates';
import { useCreateList, useIsOnline, useLists, useMe, usePantry } from '@/lib/queries';
import { RequireSession } from '@/lib/session';

export default function ListsScreen() {
  return (
    <RequireSession>
      <Lists />
    </RequireSession>
  );
}

function Lists() {
  const lists = useLists();
  const me = useMe();
  const household = me.data?.households[0];

  return (
    <Screen>
      {household ? null : me.isSuccess ? (
        <Card>
          <ThemedText type="smallBold">Set up your household</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Create a household to share lists with your family. Your own lists stay private either way.
          </ThemedText>
          <Link href="/household" asChild>
            <Button kind="secondary" title="Set up household" onPress={() => {}} />
          </Link>
        </Card>
      ) : null}

      {household ? <ShoppingCard /> : null}
      {household ? <PantryLink /> : null}

      {lists.isPending ? <Loading /> : null}
      {lists.data ? null : <ErrorText error={lists.error} />}
      {lists.data?.length === 0 ? (
        <ThemedText themeColor="textSecondary" style={styles.empty}>
          No lists yet. Create your first one below.
        </ThemedText>
      ) : null}
      {lists.data?.map((list) => (
        <Link key={list.id} href={{ pathname: '/lists/[id]', params: { id: list.id } }} asChild>
          <Pressable>
            <Card style={styles.row}>
              <View style={styles.rowText}>
                <ThemedText type="smallBold">{list.name}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {list.ownerId === me.data?.user.id
                    ? visibilityLabel(list.visibility, household?.name)
                    : 'Shared with you'}
                </ThemedText>
              </View>
              <ThemedText type="small" themeColor="textSecondary">
                {list.openItems === 0 ? 'All done' : `${list.openItems} to get`}
              </ThemedText>
            </Card>
          </Pressable>
        </Link>
      ))}

      {/* Your lists first; making a new one is the rarer job. */}
      <NewList householdId={household?.id ?? null} householdName={household?.name} />
    </Screen>
  );
}

/** The pantry sits with the lists: what's at home is the other half of what to buy. */
function PantryLink() {
  const pantry = usePantry();
  const items = pantry.data ?? [];
  const soon = items.filter((i) => i.inStock && i.useBy && daysLeft(i.useBy, today()) <= USE_SOON_DAYS).length;
  const out = items.filter((i) => !i.inStock).length;
  const summary = [
    `${items.length - out} at home`,
    soon ? `${soon} to use soon` : null,
    out ? `${out} ran out` : null,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <Link href="/pantry" asChild>
      <Pressable>
        <Card style={styles.row}>
          <View style={styles.rowText}>
            <ThemedText type="smallBold">Pantry</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              What&apos;s at home, for everyone
            </ThemedText>
          </View>
          <ThemedText type="small" themeColor={soon ? 'tint' : 'textSecondary'}>
            {pantry.data ? summary : ''}
          </ThemedText>
        </Card>
      </Pressable>
    </Link>
  );
}

function NewList({ householdId, householdName }: { householdId: string | null; householdName?: string }) {
  const create = useCreateList();
  const online = useIsOnline();
  const [name, setName] = useState('');
  const [shared, setShared] = useState(true);

  function submit() {
    if (!name.trim()) return;
    const share = shared && householdId !== null;
    create.mutate(
      {
        name: name.trim(),
        kind: share ? 'household' : 'personal',
        householdId,
        visibility: share ? 'household' : 'private',
      },
      { onSuccess: () => setName('') },
    );
  }

  return (
    <Card>
      <TextField placeholder="New list, e.g. Weekly groceries" value={name} onChangeText={setName} onSubmitEditing={submit} />
      {householdId ? (
        <View style={styles.chips}>
          <Chip label={`Share with ${householdName ?? 'household'}`} selected={shared} onPress={() => setShared(true)} />
          <Chip label="Just me" selected={!shared} onPress={() => setShared(false)} />
        </View>
      ) : null}
      <ErrorText error={create.error} />
      <Button
        title={online ? 'Create list' : 'Create list (needs a connection)'}
        onPress={submit}
        busy={create.isPending}
        disabled={!name.trim() || !online}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  rowText: { flex: 1, gap: Spacing.half },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  empty: { textAlign: 'center', marginTop: Spacing.four },
});
