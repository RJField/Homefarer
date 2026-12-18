import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/**
 * Small charts for the Insights and visitor analytics screens. One series
 * each, in the room's colour, so they need no legend. Values are in the text
 * colours, never the bar's, and every bar names its value for screen readers.
 * Tapping a column shows its value under the chart.
 */

/** A big number with what it counts. */
export function StatTile({ value, label }: { value: string | number; label: string }) {
  const theme = useTheme();
  return (
    <View style={[styles.tile, { backgroundColor: theme.backgroundSelected }]} accessible accessibilityLabel={`${label}: ${value}`}>
      <ThemedText type="subtitle">{value}</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
    </View>
  );
}

export function StatRow({ children }: { children: React.ReactNode }) {
  return <View style={styles.tiles}>{children}</View>;
}

/** Columns over time or over named buckets (weeks, weekdays, hours), with the first and last labelled. */
export function ColumnChart({
  values,
  labels,
  describe,
  height = 96,
}: {
  values: number[];
  /** One per column; shown at the ends, and for the tapped column. */
  labels: string[];
  /** What a column says when tapped or read out, such as "3 meals". */
  describe: (value: number) => string;
  height?: number;
}) {
  const theme = useTheme();
  const [picked, setPicked] = useState<number | null>(null);
  const max = Math.max(1, ...values);
  return (
    <View>
      <View style={[styles.columns, { height, borderBottomColor: theme.border }]}>
        {values.map((v, i) => (
          <Pressable
            key={i}
            style={styles.columnHit}
            onPress={() => setPicked(picked === i ? null : i)}
            accessibilityRole="button"
            accessibilityLabel={`${labels[i]}: ${describe(v)}`}>
            <View
              style={[
                styles.column,
                {
                  height: v > 0 ? Math.max(3, (v / max) * height) : 0,
                  backgroundColor: theme.tint,
                  opacity: picked === null || picked === i ? 1 : 0.45,
                },
              ]}
            />
          </Pressable>
        ))}
      </View>
      <View style={styles.axis}>
        <ThemedText type="small" themeColor="textSecondary">
          {labels[0]}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {labels[labels.length - 1]}
        </ThemedText>
      </View>
      <ThemedText type="small" themeColor="textSecondary" style={styles.picked}>
        {picked !== null ? `${labels[picked]}: ${describe(values[picked] ?? 0)}` : `Most: ${describe(Math.max(0, ...values))}`}
      </ThemedText>
    </View>
  );
}

/** A ranked list with a bar under each name, longest first. */
export function BarList({ rows, empty = 'Nothing yet' }: { rows: { label: string; value: number; detail?: string }[]; empty?: string }) {
  const theme = useTheme();
  if (rows.length === 0)
    return (
      <ThemedText type="small" themeColor="textSecondary">
        {empty}
      </ThemedText>
    );
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <View style={styles.barList}>
      {rows.map((r, i) => (
        <View key={`${r.label}-${i}`} accessible accessibilityLabel={`${r.label}: ${r.detail ?? r.value}`}>
          <View style={styles.barLabel}>
            <ThemedText type="small" style={styles.flex} numberOfLines={1}>
              {r.label}
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {r.detail ?? r.value}
            </ThemedText>
          </View>
          <View style={[styles.track, { backgroundColor: theme.backgroundSelected }]}>
            <View style={[styles.bar, { width: `${(r.value / max) * 100}%`, backgroundColor: theme.tint }]} />
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  tile: { flexGrow: 1, flexBasis: 130, borderRadius: 12, padding: Spacing.three, gap: Spacing.half },
  columns: { flexDirection: 'row', alignItems: 'flex-end', borderBottomWidth: StyleSheet.hairlineWidth },
  // 2px between columns; the whole column height is the tap target.
  columnHit: { flex: 1, height: '100%', justifyContent: 'flex-end', paddingHorizontal: 1 },
  column: { borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  axis: { flexDirection: 'row', justifyContent: 'space-between', marginTop: Spacing.one },
  picked: { marginTop: Spacing.one },
  barList: { gap: Spacing.two },
  barLabel: { flexDirection: 'row', gap: Spacing.two, alignItems: 'baseline' },
  flex: { flex: 1 },
  track: { height: 8, borderRadius: 4, overflow: 'hidden', marginTop: Spacing.half },
  bar: { height: 8, borderRadius: 4 },
});
