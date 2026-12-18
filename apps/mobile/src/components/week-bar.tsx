import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { addDays, fromDay, today, weekStart } from '@/lib/dates';

/** "This week", "Next week" or "Week of 21 Dec", for a week's Monday. */
export function weekLabel(start: string): string {
  const now = weekStart(today());
  if (start === now) return 'This week';
  if (start === addDays(now, 7)) return 'Next week';
  return `Week of ${fromDay(start).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`;
}

/** The days a week shows: this week from today on, other weeks whole. Past days of this week are behind you. */
export function daysToShow(start: string): string[] {
  const now = today();
  return Array.from({ length: 7 }, (_, i) => addDays(start, i)).filter((d) => start !== weekStart(now) || d >= now);
}

/** Steps a screen back and forth a week at a time. `range` says which days it shows, beside the week's name. */
export function WeekBar({ start, onChange, range }: { start: string; onChange: (start: string) => void; range?: string }) {
  return (
    <View style={styles.weekBar}>
      <Button kind="secondary" title="‹" onPress={() => onChange(addDays(start, -7))} style={styles.arrow} />
      <ThemedText type="smallBold" style={styles.weekLabel}>
        {weekLabel(start)}
        {range ? (
          <ThemedText type="small" themeColor="textSecondary">
            {`  ${range}`}
          </ThemedText>
        ) : null}
      </ThemedText>
      <Button kind="secondary" title="›" onPress={() => onChange(addDays(start, 7))} style={styles.arrow} />
    </View>
  );
}

const styles = StyleSheet.create({
  weekBar: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  weekLabel: { flex: 1, textAlign: 'center' },
  arrow: { minWidth: 48 },
});
