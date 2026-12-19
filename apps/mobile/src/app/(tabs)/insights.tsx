import type { HouseholdInsights } from '@homefarer/shared';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { BarList, ColumnChart, StatRow, StatTile } from '@/components/insight-charts';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, ErrorText, Loading, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { api, type Household } from '@/lib/api';
import { fromDay, SLOT_LABEL, today } from '@/lib/dates';
import { useMe } from '@/lib/queries';
import { RequireSession } from '@/lib/session';
import { track } from '@/lib/analytics';

/**
 * Insights: what the household has been up to, from its own data. Everything
 * is counted on the server from what this person can see, so someone's
 * private list or meal only shows up in their own numbers.
 */
export default function InsightsScreen() {
  return (
    <RequireSession>
      <Insights />
    </RequireSession>
  );
}

const PERIODS = [
  { weeks: 4, label: '4 weeks' },
  { weeks: 12, label: '3 months' },
  { weeks: 52, label: 'A year' },
] as const;

function Insights() {
  const me = useMe();
  const [weeks, setWeeks] = useState<number>(12);
  const household = me.data?.households[0];
  const day = today();
  const data = useQuery({
    queryKey: ['insights', household?.id ?? '', day, weeks],
    queryFn: () => api.insights(household!.id, day, weeks),
    enabled: Boolean(household),
  });

  if (me.isPending)
    return (
      <Screen>
        <Loading />
      </Screen>
    );

  return (
    <Screen>
      {!household ? (
        <Card>
          <ThemedText type="small" themeColor="textSecondary">
            Insights show what your household has been up to. Start or join a household first.
          </ThemedText>
        </Card>
      ) : (
        <>
          <View style={styles.periods} accessibilityRole="radiogroup">
            {PERIODS.map((p) => (
              <Chip key={p.weeks} label={p.label} selected={weeks === p.weeks} onPress={() => {
                  setWeeks(p.weeks);
                  track('insights_period', { weeks: p.weeks });
                }} />
            ))}
          </View>
          <ErrorText error={data.error} />
          {data.isPending ? <Loading /> : data.data ? <Report insights={data.data} household={household} /> : null}
        </>
      )}
      {me.data?.analyticsAdmin ? (
        <Card>
          <ThemedText type="smallBold">Usage analytics</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Visits, sessions, actions, errors and feature use across this whole Homefarer server, for whoever runs it.
            Kept on this server only.
          </ThemedText>
          <Button kind="secondary" title="Open usage analytics" onPress={() => router.push('/visitors')} />
        </Card>
      ) : null}
    </Screen>
  );
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** A tile's label, which sits under its number: "1 meal planned", "3 meals planned". */
const one = (n: number, single: string, many: string) => (n === 1 ? single : many);
const weekLabel = (week: string) => fromDay(week).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const SOURCE_LABEL = { manual: 'Typed in', recipe: 'From a recipe', meal_plan: 'From the plan', chat: 'From a chat' } as const;

function Report({ insights, household }: { insights: HouseholdInsights; household: Household }) {
  const { totals } = insights;
  const name = (userId: string) => household.members.find((m) => m.userId === userId)?.name ?? 'Someone';
  const weekLabels = insights.weeks.map((w) => `Week of ${weekLabel(w.week)}`);
  const byPerson = (field: keyof Omit<HouseholdInsights['people'][number], 'userId'>, one: string, many?: string) =>
    insights.people
      .filter((p) => p[field] > 0)
      .sort((a, b) => b[field] - a[field])
      .map((p) => ({ label: name(p.userId), value: p[field], detail: plural(p[field], one, many) }));

  return (
    <>
      <ThemedText type="small" themeColor="textSecondary">
        {fromDay(insights.from).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })} to today.
        Counted from what you can see in the app.
      </ThemedText>
      <StatRow>
        <StatTile value={totals.mealsPlanned} label={one(totals.mealsPlanned, 'meal planned', 'meals planned')} />
        <StatTile value={totals.recipesCooked} label={one(totals.recipesCooked, 'different recipe', 'different recipes')} />
        <StatTile value={totals.itemsTicked} label={one(totals.itemsTicked, 'grocery bought', 'groceries bought')} />
        <StatTile value={totals.trips} label={one(totals.trips, 'shopping trip', 'shopping trips')} />
        <StatTile value={totals.choresDone} label={one(totals.choresDone, 'chore done', 'chores done')} />
        <StatTile value={totals.recipesAdded} label={one(totals.recipesAdded, 'new recipe', 'new recipes')} />
      </StatRow>

      <Card>
        <ThemedText type="smallBold">Meals each week</ThemedText>
        <ColumnChart values={insights.weeks.map((w) => w.meals)} labels={weekLabels} describe={(n) => plural(n, 'meal')} />
        <BarList
          rows={insights.slots.filter((s) => s.meals > 0).map((s) => ({ label: SLOT_LABEL[s.slot], value: s.meals, detail: plural(s.meals, 'meal') }))}
          empty="No meals planned yet"
        />
      </Card>

      <Card>
        <ThemedText type="smallBold">Most planned recipes</ThemedText>
        <BarList
          rows={insights.topRecipes.map((r) => ({ label: r.title, value: r.times, detail: plural(r.times, 'time') }))}
          empty="Plan a few meals to see favourites"
        />
      </Card>

      <Card>
        <ThemedText type="smallBold">Shopping</ThemedText>
        <ColumnChart
          values={insights.weeks.map((w) => w.itemsTicked)}
          labels={weekLabels}
          describe={(n) => plural(n, 'item') + ' ticked off'}
        />
        <ThemedText type="small" themeColor="textSecondary">
          {totals.itemsAdded} added to lists
          {totals.tripMinutes !== null ? `, and a shopping trip takes about ${totals.tripMinutes} min` : ''}.
        </ThemedText>
        <ThemedText type="smallBold">Most added</ThemedText>
        <BarList rows={insights.topItems.map((i) => ({ label: i.name, value: i.times, detail: plural(i.times, 'time') }))} />
        <ThemedText type="smallBold">Where groceries come from</ThemedText>
        <BarList
          rows={insights.itemSources.filter((s) => s.items > 0).map((s) => ({ label: SOURCE_LABEL[s.source], value: s.items, detail: plural(s.items, 'item') }))}
        />
        {totals.trips > 0 ? (
          <>
            <ThemedText type="smallBold">Shopping days</ThemedText>
            <ColumnChart values={insights.tripDays} labels={WEEKDAYS} describe={(n) => plural(n, 'trip')} height={56} />
          </>
        ) : null}
      </Card>

      <Card>
        <ThemedText type="smallBold">Chores each week</ThemedText>
        <ColumnChart values={insights.weeks.map((w) => w.choresDone)} labels={weekLabels} describe={(n) => plural(n, 'chore') + ' done'} />
      </Card>

      <Card>
        <ThemedText type="smallBold">Who does what</ThemedText>
        <PersonSection title="Cooked" rows={byPerson('mealsCooked', 'meal')} />
        <PersonSection title="Chores done" rows={byPerson('choresDone', 'chore')} />
        <PersonSection title="Added to lists" rows={byPerson('itemsAdded', 'item')} />
        <PersonSection title="Ticked off while shopping" rows={byPerson('itemsTicked', 'item')} />
        <PersonSection title="Shopping trips" rows={byPerson('trips', 'trip')} />
      </Card>
    </>
  );
}

function PersonSection({ title, rows }: { title: string; rows: { label: string; value: number; detail: string }[] }) {
  if (rows.length === 0) return null;
  return (
    <View style={styles.person}>
      <ThemedText type="small" themeColor="textSecondary">
        {title}
      </ThemedText>
      <BarList rows={rows} />
    </View>
  );
}

const styles = StyleSheet.create({
  periods: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  person: { gap: Spacing.one, marginTop: Spacing.one },
});
