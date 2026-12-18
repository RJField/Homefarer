import {
  cycleStart, lastWeekDay, nextCycleStart, planCycleLabel, WEEK_DAY_LABEL, WEEK_DAYS, type PlanCycle,
} from '@homefarer/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Card, Chip, ErrorText } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { settingsKeeper } from '@/lib/onboarding';
import { api, type Household, type Me } from '@/lib/api';
import { addDays, fromDay, today } from '@/lib/dates';
import { keys } from '@/lib/queries';

/** "Mon 21 Dec". */
function dateLabel(day: string): string {
  return fromDay(day).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
}

const LIST_MODES = [
  { key: 'same', label: 'Keep one list', hint: 'What was ticked off is cleared away; everything still to buy stays.' },
  { key: 'fresh', label: 'Start a new list', hint: "Everything still to buy moves to the new list. Last time's list stays, with what was bought." },
] as const;

/**
 * When the household's planning starts over: which day, every week or every other week, and what happens to the
 * grocery list. Each new cycle gets a new check-in, and the list is reset the first time anyone opens the app in it.
 * The owner changes it; everyone else sees what's set.
 */
export function PlanCycleCard({ household }: { household: Household }) {
  const qc = useQueryClient();
  const [error, setError] = useState<unknown>(null);
  const canChange = household.role === 'owner';
  const cycle = household.planCycle;
  const now = today();
  const next = nextCycleStart(cycle, now);

  async function save(changes: Partial<PlanCycle>) {
    setError(null);
    const merged: PlanCycle = { ...cycle, ...changes };
    // The anchor always falls on the start day, so the server and this screen agree on which week is which.
    const value = { ...merged, anchor: lastWeekDay(merged.anchor, merged.startDay) };
    const before = qc.getQueryData<Me>(keys.me);
    qc.setQueryData<Me>(keys.me, (me) =>
      me && { ...me, households: me.households.map((h) => (h.id === household.id ? { ...h, planCycle: value } : h)) },
    );
    try {
      await api.setPlanCycle(household.id, value);
    } catch (e) {
      qc.setQueryData(keys.me, before);
      setError(e);
    } finally {
      await qc.invalidateQueries({ queryKey: keys.me });
    }
  }

  // The two next possible start days for every other week; picking one says which week the pair begins on.
  const firstStart = addDays(lastWeekDay(now, cycle.startDay), 7);
  const fortnightChoices = [firstStart, addDays(firstStart, 7)];
  const startDayChanged = (d: (typeof WEEK_DAYS)[number]) =>
    save({ startDay: d, anchor: addDays(lastWeekDay(now, d), 7) });

  return (
    <Card>
      <ThemedText type="smallBold">Weekly planning cycle</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        {planCycleLabel(cycle)}, a new check-in starts and the grocery list resets. Next: {dateLabel(next)}.
      </ThemedText>
      {canChange ? (
        <>
          <ThemedText type="small" themeColor="textSecondary" style={styles.label}>
            Starts on
          </ThemedText>
          <View style={styles.chips}>
            {WEEK_DAYS.map((d) => (
              <Chip key={d} role="radio" label={WEEK_DAY_LABEL[d]} selected={cycle.startDay === d} onPress={() => startDayChanged(d)} />
            ))}
          </View>
          <ThemedText type="small" themeColor="textSecondary" style={styles.label}>
            How often
          </ThemedText>
          <View style={styles.chips}>
            <Chip role="radio" label="Every week" selected={cycle.weeks === 1} onPress={() => save({ weeks: 1 })} />
            <Chip role="radio" label="Every other week" selected={cycle.weeks === 2} onPress={() => save({ weeks: 2, anchor: firstStart })} />
          </View>
          {cycle.weeks === 2 ? (
            <>
              <ThemedText type="small" themeColor="textSecondary" style={styles.label}>
                Next new cycle
              </ThemedText>
              <View style={styles.chips}>
                {fortnightChoices.map((d) => (
                  <Chip
                    key={d}
                    role="radio"
                    label={dateLabel(d)}
                    selected={cycleStart(cycle, d) === d}
                    onPress={() => save({ anchor: d })}
                  />
                ))}
              </View>
            </>
          ) : null}
          <ThemedText type="small" themeColor="textSecondary" style={styles.label}>
            The grocery list
          </ThemedText>
          <View style={styles.chips}>
            {LIST_MODES.map((m) => (
              <Chip key={m.key} role="radio" label={m.label} selected={cycle.list === m.key} onPress={() => save({ list: m.key })} />
            ))}
          </View>
          <ThemedText type="small" themeColor="textSecondary">
            {LIST_MODES.find((m) => m.key === cycle.list)!.hint}
          </ThemedText>
        </>
      ) : (
        <ThemedText type="small" themeColor="textSecondary">
          {LIST_MODES.find((m) => m.key === cycle.list)!.hint} {settingsKeeper(household)} can change this.
        </ThemedText>
      )}
      <ErrorText error={error} />
    </Card>
  );
}

const styles = StyleSheet.create({
  label: { marginTop: Spacing.one },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
});
