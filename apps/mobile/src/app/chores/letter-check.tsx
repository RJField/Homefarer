import { letterItemWanted, markQuotes, switchLetterItem, type LetterCheck, type LetterItem } from '@homefarer/shared';
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ComparePhotos } from '@/components/photo-check';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, ErrorText, Loading, Screen, TextField } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { track } from '@/lib/analytics';
import { api, type Household } from '@/lib/api';
import { addDays, longDay, today } from '@/lib/dates';
import { letterChore, letterEvent, letterItemWhen, pendingLetter, setLetter, type ReadLetter } from '@/lib/letter';
import { togglePerson, whoLabel } from '@/lib/people';
import { keys, useMe } from '@/lib/queries';
import { discardPhotos } from '@/lib/recipe-photos';
import { RequireSession } from '@/lib/session';

/** What a letter asks for, to check before any of it is added. */
export default function LetterCheckScreen() {
  return (
    <RequireSession>
      <LetterLoader />
    </RequireSession>
  );
}

function LetterLoader() {
  const [letter] = useState(pendingLetter);
  const me = useMe();
  useEffect(() => {
    setLetter(null);
    // Photos are never kept: they go when this screen does.
    return discardPhotos;
  }, []);
  const household = me.data?.households[0];
  if (me.isPending) return <Loading />;
  if (!letter || !household || !me.data) {
    // Opened by its address, or reloaded: the reading was only in memory.
    return (
      <Screen>
        <Card>
          <ThemedText type="smallBold">Nothing to check</ThemedText>
          <Button title="Read a letter" onPress={() => router.replace('/chores/letter')} />
        </Card>
      </Screen>
    );
  }
  return <LetterCheckForm letter={letter} household={household} myId={me.data.user.id} />;
}

/** An item on the screen, with what the person changed. */
type Row = { key: number; item: LetterItem; wanted: boolean; assigneeIds: string[]; added: boolean };

/** How far ahead the Chores tab's Mine and Everyone look. */
const CHORES_AHEAD = 13;

const CHECK_TEXT: Record<LetterCheck, string> = {
  no_day: 'The letter gives no day, so this is today’s date. Tap Change to pick another.',
  past: 'The date has already gone by.',
  weekday: 'The day of the week in the letter doesn’t match the date. Check which is right.',
  unclear: 'Part of this was hard to read. Check it against the letter.',
  no_quote: 'Couldn’t find the letter’s words for this. Check it against the letter.',
};

function LetterCheckForm({ letter, household, myId }: { letter: ReadLetter; household: Household; myId: string }) {
  const theme = useTheme();
  const qc = useQueryClient();
  const [rows, setRows] = useState<Row[]>(() =>
    letter.items.map((item, key) => ({ key, item, wanted: letterItemWanted(item), assigneeIds: [myId], added: false })),
  );
  const [open, setOpen] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const waiting = rows.filter((r) => !r.added);
  const picked = waiting.filter((r) => r.wanted);
  const change = (key: number, next: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...next } : r)));

  /** One at a time, each ticked off as it's in, so trying again after a failure never adds anything twice. */
  async function add() {
    setBusy(true);
    setError(null);
    try {
      for (const r of picked) {
        if (r.item.kind === 'event') await api.createEvent(letterEvent(r.item, letter.from));
        else await api.createChore(letterChore(r.item, letter.from, r.assigneeIds));
        change(r.key, { added: true });
      }
      track('letter_added', { found: rows.length, added: picked.length });
      setDone(true);
    } catch (e) {
      setError(e);
    } finally {
      qc.invalidateQueries({ queryKey: keys.chores });
      qc.invalidateQueries({ queryKey: keys.events });
      setBusy(false);
    }
  }

  if (done) {
    const added = rows.filter((r) => r.added);
    return (
      <Screen>
        <Card>
          <ThemedText type="smallBold">Added</ThemedText>
          {added.map((r) => (
            <View key={r.key}>
              <ThemedText>{r.item.title}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {place(r, household, myId)} · {letterItemWhen(r.item)}
              </ThemedText>
            </View>
          ))}
          {added.some((r) => r.item.kind === 'chore' && r.item.day > addDays(today(), CHORES_AHEAD)) ? (
            <ThemedText type="small" themeColor="textSecondary">
              Chores more than two weeks away are under All chores until then.
            </ThemedText>
          ) : null}
        </Card>
        <Button title="Done" onPress={() => router.back()} />
        {added.some((r) => r.item.kind === 'event') ? (
          <Button kind="secondary" title="Open the family calendar" onPress={() => router.replace('/events')} />
        ) : null}
      </Screen>
    );
  }

  const quotes = (open === null ? waiting : waiting.filter((r) => r.key === open)).flatMap((r) => r.item.quotes);
  return (
    <Screen>
      <View>
        <ThemedText type="smallBold">
          {rows.length === 0 ? 'Nothing to do in this letter' : rows.length === 1 ? 'Found 1 thing' : `Found ${rows.length} things`}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {rows.length === 0
            ? 'It doesn’t seem to ask for anything. Compare with what it says below, or add a chore yourself.'
            : `${letter.from ? `From ${letter.from}. ` : ''}Untick what you don’t need, and tap Change to fix anything. Everyone at home sees what you add.`}
        </ThemedText>
      </View>

      {waiting.map((r) => (
        <ItemCard
          key={r.key}
          row={r}
          household={household}
          myId={myId}
          open={open === r.key}
          onOpen={() => setOpen(open === r.key ? null : r.key)}
          onChange={(next) => change(r.key, next)}
        />
      ))}

      <ErrorText error={error} />
      {rows.length > 0 ? (
        <Button
          title={picked.length === waiting.length ? (picked.length === 1 ? 'Add it' : `Add all ${picked.length}`) : `Add ${picked.length} of ${waiting.length}`}
          onPress={add}
          busy={busy}
          disabled={picked.length === 0 || picked.some((r) => !r.item.title.trim())}
        />
      ) : (
        <Button title="Add a chore yourself" onPress={() => router.replace('/chores/edit')} />
      )}

      <Card>
        <ThemedText type="smallBold">What the letter says</ThemedText>
        <ThemedText type="small">
          {markQuotes(letter.text, quotes).map((part, n) =>
            part.marked ? (
              <ThemedText key={n} type="small" style={{ backgroundColor: theme.accent, color: theme.onAccent }}>
                {part.text}
              </ThemedText>
            ) : (
              part.text
            ),
          )}
        </ThemedText>
      </Card>
      <ComparePhotos uris={letter.uris} back="Back to what it found" />
    </Screen>
  );
}

/** Where an item goes: "Family calendar", or "Chore for you and Sam". */
function place(r: Row, household: Household, myId: string): string {
  if (r.item.kind === 'event') return 'Family calendar';
  const who = whoLabel(household, r.assigneeIds, myId);
  return who ? `Chore for ${who.replace(/^You/, 'you')}` : 'Chore, nobody yet';
}

function ItemCard({
  row,
  household,
  myId,
  open,
  onOpen,
  onChange,
}: {
  row: Row;
  household: Household;
  myId: string;
  open: boolean;
  onOpen: () => void;
  onChange: (next: Partial<Row>) => void;
}) {
  const theme = useTheme();
  const { item, wanted } = row;
  const edit = (next: Partial<LetterItem>) => onChange({ item: { ...item, ...next } });
  /** Picking a day settles what was wrong with the old one, and ticks the item. */
  const moveDay = (by: number) =>
    onChange({
      wanted: true,
      item: {
        ...item,
        day: addDays(item.day, by),
        endDay: item.endDay ? addDays(item.endDay, by) : null,
        checks: item.checks.filter((c) => c !== 'no_day' && c !== 'past' && c !== 'weekday'),
      },
    });

  return (
    <Card style={wanted ? undefined : styles.off}>
      <View style={styles.head}>
        <Pressable
          accessibilityRole="checkbox"
          accessibilityLabel={item.title}
          accessibilityState={{ checked: wanted }}
          hitSlop={8}
          onPress={() => onChange({ wanted: !wanted })}
          style={[styles.box, { borderColor: wanted ? theme.tint : theme.textSecondary, backgroundColor: wanted ? theme.tint : 'transparent' }]}>
          <ThemedText type="smallBold" style={{ color: wanted ? theme.onTint : 'transparent' }}>
            ✓
          </ThemedText>
        </Pressable>
        <View style={styles.flex}>
          <ThemedText type="smallBold">{item.title}</ThemedText>
          <ThemedText type="small">{letterItemWhen(item)}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {place(row, household, myId)}
            {item.location ? ` · ${item.location}` : ''}
          </ThemedText>
          {item.detail ? (
            <ThemedText type="small" themeColor="textSecondary">
              {item.detail}
            </ThemedText>
          ) : null}
          {item.quotes.length ? (
            <ThemedText type="small" themeColor="textSecondary" style={styles.quote}>
              {item.quotes.map((q) => `“${q.replace(/\s+/g, ' ')}”`).join(' ')}
            </ThemedText>
          ) : null}
          {item.checks.map((c) => (
            <ThemedText key={c} type="small" themeColor="danger">
              {CHECK_TEXT[c]}
            </ThemedText>
          ))}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${open ? 'Close' : 'Change'} ${item.title}`}
          accessibilityState={{ expanded: open }}
          hitSlop={12}
          onPress={onOpen}>
          <ThemedText type="smallBold" style={{ color: theme.tint }}>
            {open ? 'Close' : 'Change'}
          </ThemedText>
        </Pressable>
      </View>
      {open ? (
        <>
          <TextField label="What" value={item.title} onChangeText={(title) => edit({ title })} maxLength={200} />
          <View style={styles.chips}>
            <Chip label="Chore" selected={item.kind === 'chore'} onPress={() => onChange({ item: switchLetterItem(item, 'chore') })} />
            <Chip label="Family calendar" selected={item.kind === 'event'} onPress={() => onChange({ item: switchLetterItem(item, 'event') })} />
          </View>
          <View style={styles.stepper}>
            <Button kind="secondary" title="‹" onPress={() => moveDay(-1)} style={styles.arrow} />
            <ThemedText style={styles.stepperText}>{longDay(item.day)}</ThemedText>
            <Button kind="secondary" title="›" onPress={() => moveDay(1)} style={styles.arrow} />
          </View>
          {item.kind === 'chore' ? (
            <View style={styles.chips}>
              {household.members.map((m) => (
                <Chip
                  key={m.userId}
                  role="checkbox"
                  label={m.userId === myId ? `${m.name} (me)` : m.name}
                  selected={row.assigneeIds.includes(m.userId)}
                  onPress={() => onChange({ assigneeIds: togglePerson(row.assigneeIds, m.userId) })}
                />
              ))}
              <Chip label="Nobody yet" selected={row.assigneeIds.length === 0} onPress={() => onChange({ assigneeIds: [] })} />
            </View>
          ) : (
            <ThemedText type="small" themeColor="textSecondary">
              You can change its times on the family calendar once it’s added.
            </ThemedText>
          )}
        </>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: Spacing.half },
  off: { opacity: 0.6 },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.three },
  box: { width: 24, height: 24, borderRadius: 7, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  quote: { fontStyle: 'italic' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  stepperText: { flex: 1, textAlign: 'center' },
  arrow: { minWidth: 44 },
});
