import {
  DAILY_TARGET_INFO, LIMIT_INFO, PLATE_LABEL, WEEKLY_AIM_INFO, type DietGoals, type GoalProgress, type GoalStatus,
  type LimitUse, type Nutrients, type PlateGroup, type RecipeNutrition,
} from '@homefarer/shared';
import { type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useScheme, useTheme } from '@/hooks/use-theme';

/**
 * Pieces of the Kitchen's Health tab, shared with the goals editor and the
 * recipe page. Colours that carry meaning (how a goal is going, which part
 * of the plate) never stand alone: there's always a word or an icon beside them.
 */

// ---- Colours ----

/** How a goal is going. Fixed across themes, always shown with an icon and a word. */
const STATUS_COLOUR = {
  light: { good: '#0a8f1f', warning: '#c98a00', serious: '#d9682f', critical: '#dc3c3d' },
  dark: { good: '#0aac23', warning: '#fbb315', serious: '#f18a59', critical: '#eb6263' },
};

export function useStatusColours() {
  return STATUS_COLOUR[useScheme()];
}

/** The plate's five parts, in a fixed order checked for colour-blind readers, and always labelled. */
const PLATE_COLOUR = {
  light: { veg: '#257de0', grains: '#f47230', protein: '#00b894', dairy: '#f2a600', extras: '#ee7fac' },
  dark: { veg: '#338ced', grains: '#e76624', protein: '#00a888', dairy: '#d28e05', extras: '#e24d8b' },
} satisfies Record<'light' | 'dark', Record<PlateGroup, string>>;

export const PLATE_ORDER: PlateGroup[] = ['veg', 'grains', 'protein', 'dairy', 'extras'];

export function usePlateColours() {
  return PLATE_COLOUR[useScheme()];
}

export const STATUS_WORD: Record<GoalStatus, { icon: string; word: string }> = {
  met: { icon: '✓', word: 'On track' },
  close: { icon: '≈', word: 'Nearly' },
  under: { icon: '↑', word: 'A bit low' },
  over: { icon: '↓', word: 'A bit high' },
  none: { icon: '·', word: 'Nothing planned' },
};

export function statusColour(status: GoalStatus | 'ok' | 'at', c: ReturnType<typeof useStatusColours>, fallback: string): string {
  if (status === 'met' || status === 'ok') return c.good;
  if (status === 'close' || status === 'at') return c.warning;
  if (status === 'under') return c.serious;
  if (status === 'over') return c.critical;
  return fallback;
}

export const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/** Plant points come in quarters (herbs and spices); shown whole, rounded down so 29¾ isn't "30". */
export const plantsLabel = (n: number) => String(Math.floor(n));

// ---- Score ring ----

/** The week's headline: goals on track out of all of them, as a ring with the number inside. */
export function ScoreRing({ met, of, size = 112 }: { met: number; of: number; size?: number }) {
  const theme = useTheme();
  const status = useStatusColours();
  const stroke = 10;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const share = of ? met / of : 0;
  const colour = !of ? theme.border : share >= 0.75 ? status.good : share >= 0.5 ? status.warning : status.serious;
  return (
    <View style={{ width: size, height: size }} accessibilityLabel={of ? `${met} of ${of} goals on track` : 'No goals yet'}>
      <Svg width={size} height={size}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={theme.backgroundSelected} strokeWidth={stroke} fill="none" />
        {of ? (
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            stroke={colour}
            strokeWidth={stroke}
            strokeLinecap="round"
            fill="none"
            strokeDasharray={`${c * share} ${c}`}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        ) : null}
      </Svg>
      <View style={[StyleSheet.absoluteFill, styles.ringText]}>
        <ThemedText style={styles.ringNumber}>{of ? `${met}/${of}` : '–'}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          on track
        </ThemedText>
      </View>
    </View>
  );
}

// ---- Bars ----

/** A thin progress bar with an optional target tick, for goals and nutrients. */
export function Meter({ value, max, colour, tick }: { value: number; max: number; colour: string; tick?: number }) {
  const theme = useTheme();
  const share = max > 0 ? Math.min(1, value / max) : 0;
  return (
    <View style={[styles.meter, { backgroundColor: theme.backgroundSelected }]}>
      <View style={[styles.meterFill, { width: `${share * 100}%`, backgroundColor: colour }]} />
      {tick !== undefined && max > 0 ? (
        <View style={[styles.tick, { left: `${Math.min(1, tick / max) * 100}%`, backgroundColor: theme.text }]} />
      ) : null}
    </View>
  );
}

/** One goal: what it is, where the week is, and how that's going, in words as well as colour. */
export function GoalRow({ goal }: { goal: GoalProgress }) {
  const theme = useTheme();
  const c = useStatusColours();
  const colour = statusColour(goal.status, c, theme.border);
  const s = STATUS_WORD[goal.status];
  // A "stay under" goal: the bar runs to 150% of the target so going over shows.
  const max = goal.direction === 'max' ? Math.max(goal.target * 1.5, goal.value) : Math.max(goal.target, goal.value);
  const scaled = goal.kind === 'daily' && goal.target !== goal.goal;
  return (
    <View style={styles.goal} accessibilityLabel={`${goal.label}: ${fmt(goal.value)} of ${fmt(goal.target)} ${goal.unit}, ${s.word}`}>
      <View style={styles.goalHead}>
        <ThemedText style={styles.emoji}>{goal.emoji}</ThemedText>
        <ThemedText type="smallBold" style={styles.flex}>
          {goal.label}
        </ThemedText>
        <ThemedText type="small">
          {goal.key === 'plants' ? plantsLabel(goal.value) : fmt(goal.value)}
          <ThemedText type="small" themeColor="textSecondary">
            {' '}
            {goal.direction === 'max' ? 'of max' : 'of'} {fmt(goal.target)} {goal.unit}
          </ThemedText>
        </ThemedText>
      </View>
      <Meter value={goal.value} max={max} colour={colour} tick={goal.direction === 'max' ? goal.target : undefined} />
      <View style={styles.goalFoot}>
        <View style={[styles.dot, { backgroundColor: colour }]} />
        <ThemedText type="small" themeColor="textSecondary">
          {s.icon} {s.word}
          {goal.kind === 'weekly' ? ' · this week' : scaled ? ` · your ${fmt(goal.goal)} a day, for the meals planned` : ' · a day'}
        </ThemedText>
      </View>
    </View>
  );
}

/** A limit as tokens: one per meal allowed, filled as they're used, with treats shown apart. */
export function LimitRow({ limit }: { limit: LimitUse }) {
  const theme = useTheme();
  const c = useStatusColours();
  const colour = statusColour(limit.status, c, theme.border);
  const slots = Math.max(limit.max, limit.used);
  const word = limit.status === 'over' ? `${limit.used - limit.max} over` : limit.status === 'at' ? 'All used' : `${limit.max - limit.used} left`;
  return (
    <View style={styles.goal} accessibilityLabel={`${limit.label}: ${limit.used} of ${limit.max} meals, ${word}${limit.excused ? `, ${limit.excused} on a cheat day or treat` : ''}`}>
      <View style={styles.goalHead}>
        <ThemedText style={styles.emoji}>{LIMIT_INFO[limit.key].emoji}</ThemedText>
        <ThemedText type="smallBold" style={styles.flex}>
          {limit.label}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {limit.used} of {limit.max} a week
        </ThemedText>
      </View>
      <View style={styles.tokens}>
        {Array.from({ length: slots }, (_, i) => (
          <View
            key={i}
            style={[
              styles.token,
              i < limit.used
                ? { backgroundColor: i >= limit.max ? c.critical : colour, borderColor: i >= limit.max ? c.critical : colour }
                : { borderColor: theme.border },
            ]}
          />
        ))}
        {Array.from({ length: limit.excused }, (_, i) => (
          <ThemedText key={`x${i}`} style={styles.treatToken} accessibilityElementsHidden>
            🎉
          </ThemedText>
        ))}
        {slots === 0 && !limit.excused ? (
          <ThemedText type="small" themeColor="textSecondary">
            None at all
          </ThemedText>
        ) : null}
      </View>
      <ThemedText type="small" themeColor="textSecondary">
        {limit.status === 'over' ? '↓' : '✓'} {word}
        {limit.excused ? ` · ${limit.excused} more on a cheat day or as a treat, not counted` : ''}
        {limit.meals.length ? ` · ${limit.meals.join(', ')}` : ''}
      </ThemedText>
    </View>
  );
}

/** Where the week's food comes from, by weight, as one segmented bar with a labelled legend. */
export function PlateBar({ plate }: { plate: Partial<Record<PlateGroup, number>> }) {
  const theme = useTheme();
  const colours = usePlateColours();
  const parts = PLATE_ORDER.filter((p) => (plate[p] ?? 0) > 0);
  if (!parts.length) return null;
  return (
    <View style={{ gap: Spacing.two }}>
      <View style={[styles.plate, { backgroundColor: theme.backgroundElement }]}>
        {parts.map((p) => (
          <View key={p} style={{ flex: plate[p]!, backgroundColor: colours[p], borderRadius: 4 }} />
        ))}
      </View>
      <View style={styles.legend}>
        {parts.map((p) => (
          <View key={p} style={styles.legendItem}>
            <View style={[styles.swatch, { backgroundColor: colours[p] }]} />
            <ThemedText type="small">
              {PLATE_LABEL[p]}{' '}
              <ThemedText type="small" themeColor="textSecondary">
                {Math.round(plate[p]! * 100)}%
              </ThemedText>
            </ThemedText>
          </View>
        ))}
      </View>
    </View>
  );
}

const NUTRIENT_ROWS: { key: keyof Nutrients; label: string; unit: string }[] = [
  { key: 'kcal', label: 'Energy', unit: 'kcal' },
  { key: 'protein', label: 'Protein', unit: 'g' },
  { key: 'carbs', label: 'Carbs', unit: 'g' },
  { key: 'sugar', label: 'of which sugars', unit: 'g' },
  { key: 'fat', label: 'Fat', unit: 'g' },
  { key: 'satFat', label: 'of which saturates', unit: 'g' },
  { key: 'fibre', label: 'Fibre', unit: 'g' },
  { key: 'salt', label: 'Salt', unit: 'g' },
];

/** A label-style table of nutrients. */
export function NutrientTable({ nutrients, note }: { nutrients: Nutrients; note?: string }) {
  const theme = useTheme();
  return (
    <View>
      {NUTRIENT_ROWS.map((row, i) => (
        <View key={row.key} style={[styles.nRow, i > 0 && { borderTopColor: theme.border, borderTopWidth: StyleSheet.hairlineWidth }]}>
          <ThemedText type={row.label.startsWith('of') ? 'small' : 'smallBold'} themeColor={row.label.startsWith('of') ? 'textSecondary' : undefined} style={[styles.flex, row.label.startsWith('of') && styles.indent]}>
            {row.label}
          </ThemedText>
          <ThemedText type="small">
            {fmt(nutrients[row.key])} {row.unit}
          </ThemedText>
        </View>
      ))}
      {note ? (
        <ThemedText type="small" themeColor="textSecondary" style={{ marginTop: Spacing.one }}>
          {note}
        </ThemedText>
      ) : null}
    </View>
  );
}

/** Rounded chips of names, such as the plants of the week. */
export function NameChips({ names, max = 40 }: { names: string[]; max?: number }) {
  const theme = useTheme();
  const shown = names.slice(0, max);
  return (
    <View style={styles.chips}>
      {shown.map((n) => (
        <View key={n} style={[styles.nameChip, { backgroundColor: theme.backgroundSelected }]}>
          <ThemedText type="small">{n}</ThemedText>
        </View>
      ))}
      {names.length > max ? (
        <ThemedText type="small" themeColor="textSecondary">
          +{names.length - max} more
        </ThemedText>
      ) : null}
    </View>
  );
}

export function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <Card>
      <View style={styles.sectionHead}>
        <ThemedText type="smallBold" style={styles.flex} accessibilityRole="header">
          {title}
        </ThemedText>
        {aside}
      </View>
      {children}
    </Card>
  );
}

// ---- Recipes ----

/** What's in one serving of a recipe, as an estimate, for the recipe page. */
export function RecipeNutritionCard({ nutrition, serves }: { nutrition: RecipeNutrition; serves: number }) {
  const theme = useTheme();
  const { read, of, missing } = nutrition.coverage;
  if (!of) return null;
  const share = read / of;
  const highlights = [
    { label: 'kcal', value: fmt(nutrition.perServing.kcal) },
    { label: 'protein', value: `${fmt(nutrition.perServing.protein)} g` },
    { label: 'fibre', value: `${fmt(nutrition.perServing.fibre)} g` },
    { label: 'veg portions', value: fmt(nutrition.vegPortions) },
  ];
  return (
    <Card>
      <View style={styles.sectionHead}>
        <ThemedText type="smallBold" style={styles.flex} accessibilityRole="header">
          Nutrition, one serving
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          of {serves}, estimated
        </ThemedText>
      </View>
      <View style={styles.highlights}>
        {highlights.map((h) => (
          <View key={h.label} style={[styles.highlight, { backgroundColor: theme.backgroundSelected }]}>
            <ThemedText style={styles.highlightValue}>{h.value}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {h.label}
            </ThemedText>
          </View>
        ))}
      </View>
      <NutrientTable nutrients={nutrition.perServing} />
      {nutrition.plants.length ? (
        <>
          <ThemedText type="small" themeColor="textSecondary">
            {nutrition.plants.length} {nutrition.plants.length === 1 ? 'plant' : 'plants'} towards your week
          </ThemedText>
          <NameChips names={nutrition.plants} />
        </>
      ) : null}
      <ThemedText type="small" themeColor="textSecondary">
        {share >= 0.999
          ? 'Worked out from every ingredient, with typical values. A guide, not a label.'
          : `Worked out from ${read} of ${of} ingredients${missing.length ? `; no amount or no match for ${missing.slice(0, 3).join(', ')}${missing.length > 3 ? '…' : ''}` : ''}. A guide, not a label.`}
      </ThemedText>
    </Card>
  );
}

// ---- Goals in words ----

/** A person's goals in a line or two, for the family list: "Salt under 5 g a day · Red meat at most twice a week". */
export function goalsSummary(goals: DietGoals): string[] {
  const out: string[] = [];
  for (const [key, value] of Object.entries(goals.daily) as [keyof typeof DAILY_TARGET_INFO, number | null][]) {
    if (value === null) continue;
    const info = DAILY_TARGET_INFO[key];
    out.push(`${info.emoji} ${info.label} ${info.direction === 'max' ? 'under' : 'at least'} ${fmt(value)} ${info.unit} a day`);
  }
  for (const [key, value] of Object.entries(goals.weekly) as [keyof typeof WEEKLY_AIM_INFO, number | null][]) {
    if (value === null) continue;
    const info = WEEKLY_AIM_INFO[key];
    out.push(`${info.emoji} ${info.label}: ${fmt(value)} ${info.unit} a week`);
  }
  for (const [key, max] of Object.entries(goals.limits) as [keyof typeof LIMIT_INFO, number][]) {
    const info = LIMIT_INFO[key];
    out.push(`${info.emoji} ${info.label} ${max === 0 ? 'not at all' : `at most ${max === 1 ? 'once' : max === 2 ? 'twice' : `${max} times`} a week`}`);
  }
  return out;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  ringText: { alignItems: 'center', justifyContent: 'center' },
  ringNumber: { fontSize: 26, lineHeight: 30, fontWeight: '700' },
  meter: { height: 8, borderRadius: 4, overflow: 'visible', position: 'relative' },
  meterFill: { height: 8, borderRadius: 4 },
  tick: { position: 'absolute', top: -3, width: 2, height: 14, borderRadius: 1, marginLeft: -1 },
  goal: { gap: Spacing.one, paddingVertical: Spacing.one },
  goalHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  goalFoot: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  dot: { width: 8, height: 8, borderRadius: 4 },
  emoji: { fontSize: 18, width: 24, textAlign: 'center' },
  tokens: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center', paddingLeft: 32 },
  token: { width: 18, height: 18, borderRadius: 9, borderWidth: 2 },
  treatToken: { fontSize: 14 },
  plate: { flexDirection: 'row', height: 20, borderRadius: 6, overflow: 'hidden', gap: 2 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.three, rowGap: Spacing.one },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  swatch: { width: 12, height: 12, borderRadius: 3 },
  nRow: { flexDirection: 'row', paddingVertical: 6, alignItems: 'center' },
  indent: { paddingLeft: Spacing.three },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.one },
  nameChip: { borderRadius: 999, paddingHorizontal: Spacing.two, paddingVertical: 2 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  highlights: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  highlight: { flexGrow: 1, flexBasis: 70, borderRadius: 12, padding: Spacing.two, alignItems: 'center' },
  highlightValue: { fontSize: 20, lineHeight: 24, fontWeight: '700' },
});
