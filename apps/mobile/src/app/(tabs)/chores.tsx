import { choreRepeatLabel } from '@homefarer/shared';
import { Link, router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ChoreRow } from '@/components/chore-row';
import { choreNeeds, NeedsSorting } from '@/components/needs-sorting';
import { ThemedText } from '@/components/themed-text';
import { AddButton, Button, Card, Chip, ErrorText, Loading, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import type { ChoreDay, Household } from '@/lib/api';
import { doneLast } from '@/lib/chore-order';
import { useNow } from '@/hooks/use-now';
import { addDays, longDay, shortDay, today } from '@/lib/dates';
import { joinNames, peopleOn } from '@/lib/people';
import { useChoreDays, useChores, useMe } from '@/lib/queries';
import { RequireSession } from '@/lib/session';

export default function ChoresScreen() {
  return (
    <RequireSession>
      <Chores />
    </RequireSession>
  );
}

type ChoreView = 'mine' | 'everyone' | 'chores';

/** How far back missed chores still show, and how far ahead the list looks. */
const LOOK_BACK = 7;
const LOOK_AHEAD = 13;

/**
 * Chores and maintenance. "Mine" is what the person has to do: anything
 * missed, today, and the next two weeks. "Everyone" is the same for the whole
 * household. "All chores" is the household's chores themselves, where the
 * owner and adults set them up and pick who does them.
 */
function Chores() {
  const me = useMe();
  const household = me.data?.households[0];
  const [view, setView] = useState<ChoreView>('mine');

  // Keep the room header in place while the screen loads.
  if (me.isPending)
    return (
      <Screen>
        <Loading />
      </Screen>
    );
  if (!household) {
    return (
      <Screen>
        <Card>
          <ThemedText type="smallBold">Set up your household</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Chores belong to a household: create one, or join yours, to share out the jobs around the home.
          </ThemedText>
          <Link href="/household" asChild>
            <Button kind="secondary" title="Set up household" onPress={() => {}} />
          </Link>
        </Card>
      </Screen>
    );
  }

  return (
    <Screen add={household.role !== 'child' ? <AddButton label="New chore" onPress={() => router.push('/chores/edit')} /> : undefined}>
      <Sorting household={household} myId={me.data!.user.id} />
      <View style={styles.chips}>
        <Chip label="Mine" selected={view === 'mine'} onPress={() => setView('mine')} />
        <Chip label="Everyone" selected={view === 'everyone'} onPress={() => setView('everyone')} />
        <Chip label="All chores" selected={view === 'chores'} onPress={() => setView('chores')} />
      </View>
      {view === 'chores' ? (
        <AllChores household={household} />
      ) : (
        <Agenda household={household} myId={me.data!.user.id} mine={view === 'mine'} />
      )}
    </Screen>
  );
}

/** Late times and times nobody does yet, at the top of every view. Shares the agenda's list. */
function Sorting({ household, myId }: { household: Household; myId: string }) {
  useNow();
  const now = today();
  const days = useChoreDays(addDays(now, -LOOK_BACK), addDays(now, LOOK_AHEAD));
  if (!days.data) return null;
  return <NeedsSorting needs={choreNeeds(days.data, now, household.role !== 'child')} household={household} myId={myId} />;
}

/** Missed ones, newest per chore, with how many earlier times were missed too. */
function missed(days: ChoreDay[], first: string): { item: ChoreDay; before: number }[] {
  const byChore = new Map<string, ChoreDay[]>();
  for (const d of days) {
    if (d.day >= first || d.status === 'done' || d.status === 'skipped') continue;
    byChore.set(d.choreId, [...(byChore.get(d.choreId) ?? []), d]);
  }
  return [...byChore.values()]
    .map((list) => ({ item: list[list.length - 1]!, before: list.length - 1 }))
    .sort((a, b) => a.item.day.localeCompare(b.item.day));
}

function Agenda({ household, myId, mine }: { household: Household; myId: string; mine: boolean }) {
  useNow(); // moves the days on at midnight while the tab stays open
  const now = today();
  const days = useChoreDays(addDays(now, -LOOK_BACK), addDays(now, LOOK_AHEAD));
  if (days.isPending) return <Loading />;
  if (!days.data) return <ErrorText error={days.error} />;

  const shown = mine ? days.data.filter((d) => d.assigneeIds.includes(myId ?? '')) : days.data;
  const late = missed(shown, now);
  const todays = doneLast(shown.filter((d) => d.day === now));
  const ahead = shown.filter((d) => d.day > now);
  const aheadDays = [...new Set(ahead.map((d) => d.day))];

  if (shown.length === 0) {
    return (
      <Card>
        <ThemedText type="smallBold">{mine ? 'Nothing for you' : 'No chores yet'}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {mine
            ? 'No chores are yours in the next two weeks. Chores picked for you show here and in your Google calendar, if you connected it.'
            : 'Set up the jobs that come back, such as bins, laundry or the dog\u2019s flea treatment, under All chores.'}
        </ThemedText>
      </Card>
    );
  }

  return (
    <>
      {late.length ? (
        <Section title="Missed">
          {late.map(({ item, before }) => (
            <ChoreRow key={`${item.choreId}/${item.day}`} item={item} household={household} showDay showWho={!mine} missedBefore={before} />
          ))}
        </Section>
      ) : null}
      <Section title="Today">
        {todays.length ? (
          todays.map((d) => <ChoreRow key={`${d.choreId}/${d.day}`} item={d} household={household} showWho={!mine} offerTake={!mine} />)
        ) : (
          <ThemedText type="small" themeColor="textSecondary">
            {mine ? 'Nothing to do today.' : 'No chores today.'}
          </ThemedText>
        )}
      </Section>
      {aheadDays.map((day) => (
        <Section key={day} title={day === addDays(now, 1) ? 'Tomorrow' : longDay(day)}>
          {doneLast(ahead.filter((d) => d.day === day)).map((d) => (
            <ChoreRow key={`${d.choreId}/${d.day}`} item={d} household={household} showWho={!mine} offerTake={!mine} />
          ))}
        </Section>
      ))}
    </>
  );
}

function AllChores({ household }: { household: Household }) {
  useNow();
  const chores = useChores(today());
  const canManage = household.role !== 'child';
  if (chores.isPending) return <Loading />;
  if (!chores.data) return <ErrorText error={chores.error} />;
  return (
    <>
      <ThemedText type="small" themeColor="textSecondary">
        {household.mealChores?.cook === false && !household.mealChores?.cleanUp
          ? 'Cooking can be a chore too: turn it on under Household.'
          : 'Cooking (and cleaning up) for planned meals shows under Mine and Everyone, and on each meal in the plan.'}
      </ThemedText>
      {chores.data.length === 0 ? (
        <ThemedText themeColor="textSecondary" style={styles.empty}>
          {canManage ? 'No chores yet. Add the jobs that come back, and pick who does them.' : 'No chores yet. An adult can set them up.'}
        </ThemedText>
      ) : null}
      {chores.data.map((c) => {
        const who = joinNames(peopleOn(household, c.assigneeIds).map((m) => m.name));
        const pet = household.pets.find((p) => p.id === c.petId);
        const when = [choreRepeatLabel(c), c.time ? `at ${c.time}` : null].filter(Boolean).join(' ');
        return (
          <Pressable
            key={c.id}
            accessibilityRole="button"
            onPress={() => router.push({ pathname: '/chores/edit', params: { id: c.id } })}
            disabled={!c.canManage}>
            <Card style={styles.choreCard}>
              <View style={styles.flex}>
                <ThemedText type="smallBold">{pet ? `${c.title} · ${pet.name}` : c.title}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {when}
                  {c.nextDay ? ` · next ${shortDay(c.nextDay)}` : ' · no more times'}
                </ThemedText>
              </View>
              <ThemedText type="small" themeColor={who ? 'text' : 'textSecondary'} style={styles.who}>
                {who || 'Nobody yet'}
              </ThemedText>
            </Card>
          </Pressable>
        );
      })}
    </>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <ThemedText type="smallBold" themeColor="textSecondary">
        {title}
      </ThemedText>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  section: { gap: Spacing.two },
  choreCard: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  who: { maxWidth: '40%', textAlign: 'right' },
  flex: { flex: 1, gap: Spacing.half },
  empty: { textAlign: 'center', marginTop: Spacing.four },
});
