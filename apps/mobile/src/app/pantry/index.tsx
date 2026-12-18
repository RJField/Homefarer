import {
  aisleOf, AISLES, cookFromPantry, daysLeft, formatAmount, parseQuickEntry, USE_SOON_DAYS, useByLabel, type Aisle,
} from '@homefarer/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, ErrorText, Loading, Screen, TextField } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api, type PantryItem } from '@/lib/api';
import { addDays, today } from '@/lib/dates';
import { keys, useIsOnline, useMe, usePantry, useRecipes } from '@/lib/queries';
import { RequireSession } from '@/lib/session';

export default function PantryScreen() {
  return (
    <RequireSession>
      <Pantry />
    </RequireSession>
  );
}

/** The aisle names read oddly inside the pantry itself. */
const SHELF: Partial<Record<Aisle, string>> = { Pantry: 'Cupboard' };

function Pantry() {
  const me = useMe();
  const household = me.data?.households[0];
  const pantry = usePantry(Boolean(household));
  const recipes = useRecipes();
  const now = today();

  const items = pantry.data ?? [];
  const soon = items
    .filter((i) => i.inStock && i.useBy && daysLeft(i.useBy, now) <= USE_SOON_DAYS)
    .sort((a, b) => a.useBy!.localeCompare(b.useBy!));
  const out = items.filter((i) => !i.inStock);
  const rest = items.filter((i) => i.inStock && !soon.includes(i));
  const shelves = AISLES.map((a) => ({ aisle: a, items: rest.filter((i) => aisleOf(i.name) === a) })).filter((s) => s.items.length);
  const ideas = cookFromPantry(recipes.data ?? [], items, soon.map((s) => s.name)).slice(0, 3);

  if (me.isSuccess && !household) {
    return (
      <Screen>
        <Card>
          <ThemedText type="smallBold">Set up your household first</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            The pantry is shared by everyone at home, so it needs a household.
          </ThemedText>
        </Card>
      </Screen>
    );
  }

  return (
    <Screen>
      <ThemedText type="small" themeColor="textSecondary">
        What&apos;s at home, for everyone in {household?.name ?? 'your household'}. Planning a meal leaves what&apos;s here off
        the grocery list, and what you tick off while shopping can be put away here.
      </ThemedText>
      <AddToPantry />

      {pantry.isPending ? <Loading /> : null}
      <ErrorText error={pantry.error} />
      {pantry.data?.length === 0 ? (
        <Card>
          <ThemedText type="smallBold">Nothing in the pantry yet</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Add a few things you always have, like rice, olive oil or eggs. Mark the ones you never want to run out of
            as staples: when one is used up, it goes on the grocery list.
          </ThemedText>
        </Card>
      ) : null}

      {soon.length ? (
        <Section title="Use soon">
          {soon.map((i) => (
            <PantryRow key={i.id} item={i} />
          ))}
        </Section>
      ) : null}

      {ideas.length ? (
        <Card>
          <ThemedText type="smallBold">Cook from the pantry</ThemedText>
          {ideas.map((idea) => (
            <Link key={idea.recipe.id} href={{ pathname: '/recipes/[id]', params: { id: idea.recipe.id } }} asChild>
              <Pressable style={styles.idea}>
                <ThemedText type="smallBold" themeColor="tint">
                  {idea.recipe.title} ›
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {idea.missing.length === 0
                    ? 'Everything is at home.'
                    : `${idea.have.length} of ${idea.have.length + idea.missing.length} at home. Still to get: ${idea.missing.slice(0, 4).join(', ')}${idea.missing.length > 4 ? '…' : ''}.`}
                  {idea.usesSoon.length ? ` Uses up ${idea.usesSoon.join(', ')}.` : ''}
                </ThemedText>
              </Pressable>
            </Link>
          ))}
        </Card>
      ) : null}

      {out.length ? (
        <Section title="Ran out" note="Staples that are used up. They went on the grocery list, and come back here when put away.">
          {out.map((i) => (
            <PantryRow key={i.id} item={i} />
          ))}
        </Section>
      ) : null}

      {shelves.map((s) => (
        <Section key={s.aisle} title={SHELF[s.aisle] ?? s.aisle}>
          {s.items.map((i) => (
            <PantryRow key={i.id} item={i} />
          ))}
        </Section>
      ))}
    </Screen>
  );
}

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <ThemedText type="small" themeColor="textSecondary">
        {title}
      </ThemedText>
      {note ? (
        <ThemedText type="small" themeColor="textSecondary">
          {note}
        </ThemedText>
      ) : null}
      <Card style={styles.rows}>{children}</Card>
    </View>
  );
}

function usePantryChange() {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: keys.pantry });
    qc.invalidateQueries({ queryKey: keys.lists });
  };
}

function AddToPantry() {
  const online = useIsOnline();
  const changed = usePantryChange();
  const [text, setText] = useState('');
  const [staple, setStaple] = useState(false);
  const [useIn, setUseIn] = useState<number | null>(null);
  const add = useMutation({
    mutationFn: () => {
      const e = parseQuickEntry(text);
      return api.addToPantry({
        name: e.text,
        quantity: e.quantity,
        unit: e.unit === 'piece' ? null : e.unit,
        staple,
        useBy: useIn === null ? null : addDays(today(), useIn),
      });
    },
    onSuccess: () => {
      setText('');
      setStaple(false);
      setUseIn(null);
      changed();
    },
  });
  const submit = () => text.trim() && add.mutate();

  return (
    <Card>
      <View style={styles.addRow}>
        <View style={styles.flex}>
          <TextField
            placeholder="Add what's at home, e.g. 1 kg rice"
            value={text}
            onChangeText={setText}
            onSubmitEditing={submit}
            submitBehavior="submit"
            returnKeyType="done"
          />
        </View>
        <Button title="Add" onPress={submit} disabled={!text.trim() || !online} busy={add.isPending} />
      </View>
      <View style={styles.chips}>
        <Chip role="checkbox" label="Staple" selected={staple} onPress={() => setStaple(!staple)} />
        <Chip label="No use-by" selected={useIn === null} onPress={() => setUseIn(null)} />
        <Chip label="Use in 3 days" selected={useIn === 3} onPress={() => setUseIn(3)} />
        <Chip label="Use within a week" selected={useIn === 7} onPress={() => setUseIn(7)} />
      </View>
      <ErrorText error={add.error} />
    </Card>
  );
}

function PantryRow({ item }: { item: PantryItem }) {
  const theme = useTheme();
  const online = useIsOnline();
  const changed = usePantryChange();
  const [open, setOpen] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const now = today();
  const update = useMutation({
    mutationFn: (body: Parameters<typeof api.updatePantryItem>[1]) => api.updatePantryItem(item.id, body),
    onSuccess: changed,
  });
  const usedUp = useMutation({
    mutationFn: () => api.usedUp(item.id),
    onSuccess: (r) => {
      if (r.listName) setSaid(`On ${r.listName}.`);
      changed();
    },
  });
  const remove = useMutation({ mutationFn: () => api.removePantryItem(item.id), onSuccess: changed });
  const amount = formatAmount(item.quantity, item.unit);
  const left = item.useBy ? daysLeft(item.useBy, now) : null;
  const detail = [
    !item.inStock ? 'On the grocery list' : null,
    item.useBy ? useByLabel(item.useBy, now) : null,
    item.staple ? 'Staple' : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <View style={styles.rowWrap}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        style={styles.row}>
        <View style={styles.flex}>
          <ThemedText themeColor={item.inStock ? 'text' : 'textSecondary'}>
            {amount ? `${amount} ` : ''}
            {item.name}
          </ThemedText>
          {detail ? (
            <ThemedText type="small" themeColor={left !== null && left <= 0 ? 'danger' : 'textSecondary'}>
              {detail}
            </ThemedText>
          ) : null}
        </View>
        <ThemedText type="smallBold" style={{ color: theme.textSecondary, transform: [{ rotate: open ? '90deg' : '0deg' }] }}>
          ›
        </ThemedText>
      </Pressable>
      {said ? (
        <ThemedText type="small" themeColor="tint">
          {said}
        </ThemedText>
      ) : null}
      {open ? (
        <View style={styles.editor}>
          <View style={styles.chips}>
            <Chip
              role="checkbox"
              label="Staple"
              selected={item.staple}
              onPress={() => update.mutate({ staple: !item.staple })}
            />
            {item.inStock ? (
              <>
                <Chip label="Use in 3 days" selected={item.useBy === addDays(now, 3)} onPress={() => update.mutate({ useBy: addDays(now, 3) })} />
                <Chip label="Within a week" selected={item.useBy === addDays(now, 7)} onPress={() => update.mutate({ useBy: addDays(now, 7) })} />
                {item.useBy ? <Chip role="button" label="No use-by" selected={false} onPress={() => update.mutate({ useBy: null })} /> : null}
              </>
            ) : null}
          </View>
          <View style={styles.actions}>
            {item.inStock ? (
              <Button
                kind="secondary"
                title={item.staple ? 'Used up, get more' : 'Used up'}
                onPress={() => usedUp.mutate()}
                busy={usedUp.isPending}
                disabled={!online}
                style={styles.flex}
              />
            ) : (
              <Button
                kind="secondary"
                title="Got it again"
                onPress={() => update.mutate({ inStock: true })}
                busy={update.isPending}
                disabled={!online}
                style={styles.flex}
              />
            )}
            <Button kind="danger" title="Remove" onPress={() => remove.mutate()} busy={remove.isPending} disabled={!online} style={styles.flex} />
          </View>
          <ErrorText error={update.error ?? usedUp.error ?? remove.error} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  addRow: { flexDirection: 'row', gap: Spacing.two, alignItems: 'flex-end' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  section: { gap: Spacing.one },
  rows: { gap: 0, paddingVertical: Spacing.one },
  rowWrap: { paddingVertical: Spacing.one },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 44 },
  editor: { gap: Spacing.two, paddingBottom: Spacing.two },
  actions: { flexDirection: 'row', gap: Spacing.two },
  idea: { gap: 2, paddingVertical: Spacing.one },
});
