import {
  applyPreset, DIET_PRESETS, NO_DIET_GOALS, WEEK_DAY_LABEL, weekdayName, type DietDay, type DietMealFacts, type HealthTrend, type HealthWeek,
  type WeekDay,
} from '@homefarer/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import {
  fmt, goalsSummary, plantsLabel, GoalRow, LimitRow, Meter, NameChips, NutrientTable, PlateBar, ScoreRing, Section, useStatusColours,
} from '@/components/health';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, ErrorText, Loading, Screen } from '@/components/ui';
import { WeekBar } from '@/components/week-bar';
import { Spacing } from '@/constants/theme';
import { useNow } from '@/hooks/use-now';
import { useTheme } from '@/hooks/use-theme';
import { addDays, SLOT_LABEL, today, weekStart } from '@/lib/dates';
import { useHealthTrend, useHealthWeek, useMarkMeal, useSaveHealthGoals } from '@/lib/queries';
import { RequireSession } from '@/lib/session';

export default function HealthScreen() {
  return (
    <RequireSession>
      <Health />
    </RequireSession>
  );
}

/**
 * The Kitchen's Health tab: the week's planned meals measured against your
 * own goals. Worked out on your server from the recipes, never by an AI, and
 * private unless you share your goals with the household.
 */
function Health() {
  useNow();
  const [start, setStart] = useState(() => weekStart(today()));
  const week = useHealthWeek(start);
  const trend = useHealthTrend(today());
  const data = week.data;

  return (
    <Screen>
      <WeekBar start={start} onChange={setStart} />
      {week.isPending ? <Loading /> : <ErrorText error={week.error} />}
      {data ? (
        <>
          <Headline data={data} />
          {data.hasGoals ? null : <QuickStart />}
          {data.week.goals.length ? (
            <Section title="Goals" aside={<EditLink />}>
              {data.week.goals.map((g) => (
                <GoalRow key={g.key} goal={g} />
              ))}
            </Section>
          ) : null}
          {data.week.limits.length ? (
            <Section
              title="Limits"
              aside={
                <ThemedText type="small" themeColor="textSecondary">
                  meals a week
                </ThemedText>
              }>
              {data.week.limits.map((l) => (
                <LimitRow key={l.key} limit={l} />
              ))}
            </Section>
          ) : null}
          <Days data={data} />
          <Plants data={data} />
          {Object.keys(data.week.plate).length ? (
            <Section title="The week on a plate">
              <ThemedText type="small" themeColor="textSecondary">
                What the planned meals are made of, by weight.
              </ThemedText>
              <PlateBar plate={data.week.plate} />
            </Section>
          ) : null}
          {data.week.coverage.estimated ? (
            <Section
              title="An average day"
              aside={
                <ThemedText type="small" themeColor="textSecondary">
                  from planned meals
                </ThemedText>
              }>
              <NutrientTable
                nutrients={data.week.average}
                note="Only what's on the plan: snacks, drinks and second helpings aren't in it."
              />
            </Section>
          ) : null}
          {trend.data ? <Trend trend={trend.data} /> : null}
          <Family data={data} />
          <Footer data={data} />
        </>
      ) : null}
    </Screen>
  );
}

function EditLink({ label = 'Edit goals' }: { label?: string }) {
  const theme = useTheme();
  return (
    <ThemedText type="smallBold" style={{ color: theme.tint }} onPress={() => router.push('/health/goals')} accessibilityRole="link">
      {label}
    </ThemedText>
  );
}

/** The ring, the notes, and the week's treats and cheat days. */
function Headline({ data }: { data: HealthWeek }) {
  const theme = useTheme();
  const w = data.week;
  const cheat = data.goals.cheat.days.map((d) => weekdayName(d));
  return (
    <Card style={styles.headline}>
      <View style={styles.headRow}>
        <ScoreRing met={w.score.met} of={w.score.of} />
        <View style={styles.flex}>
          <ThemedText type="subtitle" style={styles.headTitle}>
            {!w.coverage.meals
              ? 'Nothing planned yet'
              : !w.score.of
                ? 'Your week in food'
                : w.score.met === w.score.of
                  ? 'Everything on track'
                  : w.score.met / w.score.of >= 0.6
                    ? 'A good week'
                    : 'Room to tweak'}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {w.coverage.meals} {w.coverage.meals === 1 ? 'meal' : 'meals'} you eat
            {w.coverage.skipped ? `, ${w.coverage.skipped} skipped` : ''} · {plantsLabel(w.plants.points)} plants
          </ThemedText>
          <View style={styles.badges}>
            {cheat.length ? <Badge text={`🎉 Cheat ${cheat.length === 1 ? 'day' : 'days'}: ${cheat.join(' and ')}`} /> : null}
            {data.goals.cheat.treats ? <Badge text={`🍰 Treats ${w.treats.used} of ${w.treats.allowed}`} warn={w.treats.used > w.treats.allowed} /> : null}
            {data.goals.share === 'household' ? <Badge text="👪 Shared with the household" /> : <Badge text="🔒 Just you" />}
          </View>
        </View>
      </View>
      {w.notes.map((n) => (
        <View key={n} style={[styles.note, { backgroundColor: theme.backgroundSelected }]}>
          <ThemedText type="small">{n}</ThemedText>
        </View>
      ))}
    </Card>
  );
}

function Badge({ text, warn }: { text: string; warn?: boolean }) {
  const theme = useTheme();
  return (
    <View style={[styles.badge, { borderColor: warn ? theme.danger : theme.border }]}>
      <ThemedText type="small" themeColor={warn ? 'danger' : 'textSecondary'}>
        {text}
      </ThemedText>
    </View>
  );
}

/** No goals yet: one tap on a preset to start, or set them up by hand. */
function QuickStart() {
  const theme = useTheme();
  const save = useSaveHealthGoals();
  return (
    <Section title="Set yourself some goals">
      <ThemedText type="small" themeColor="textSecondary">
        Pick a starting point. You can change every number, add limits and choose cheat days afterwards. Your goals are
        private unless you share them.
      </ThemedText>
      <View style={styles.presets}>
        {DIET_PRESETS.map((p) => (
          <Pressable
            key={p.key}
            accessibilityRole="button"
            disabled={save.isPending}
            onPress={() => save.mutate(applyPreset(NO_DIET_GOALS, p.key))}
            style={({ pressed }) => [styles.preset, { borderColor: theme.border, backgroundColor: pressed ? theme.backgroundSelected : 'transparent' }]}>
            <ThemedText style={styles.presetEmoji}>{p.emoji}</ThemedText>
            <ThemedText type="smallBold">{p.label}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {p.blurb}
            </ThemedText>
          </Pressable>
        ))}
      </View>
      <ErrorText error={save.error} />
      <Button kind="secondary" title="Set my own goals" onPress={() => router.push('/health/goals')} />
    </Section>
  );
}

/** The seven days: energy against the day's share of the target, and each meal with treat and skip. */
function Days({ data }: { data: HealthWeek }) {
  const theme = useTheme();
  const c = useStatusColours();
  const [open, setOpen] = useState<string | null>(null);
  const kcalGoal = data.goals.daily.kcal;
  const days = data.week.days;
  const top = Math.max(1, ...days.map((d) => d.nutrients.kcal), ...(kcalGoal ? days.map((d) => kcalGoal * d.share) : [0]));
  const now = today();
  const selected = days.find((d) => d.day === open);

  return (
    <Section
      title="Day by day"
      aside={
        <ThemedText type="small" themeColor="textSecondary">
          kcal from planned meals
        </ThemedText>
      }>
      <View style={styles.dayBars}>
        {days.map((d) => {
          const target = kcalGoal ? kcalGoal * d.share : null;
          const over = target !== null && d.nutrients.kcal > target * 1.15;
          const colour = d.cheat ? theme.accent : over ? c.critical : theme.tint;
          const isOpen = open === d.day;
          return (
            <Pressable
              key={d.day}
              style={styles.dayCol}
              onPress={() => setOpen(isOpen ? null : d.day)}
              accessibilityRole="button"
              accessibilityState={{ expanded: isOpen }}
              accessibilityLabel={`${weekdayName(d.weekday)}: ${d.nutrients.kcal} kcal${target ? ` of ${Math.round(target)}` : ''}, ${d.meals.length} meals${d.cheat ? ', cheat day' : ''}`}>
              <ThemedText type="small" themeColor="textSecondary" style={styles.kcal}>
                {d.nutrients.kcal ? `${over ? '▲' : ''}${fmt(d.nutrients.kcal)}` : ''}
              </ThemedText>
              <View style={[styles.barTrack, isOpen && { backgroundColor: theme.backgroundSelected }]}>
                {target ? <View style={[styles.targetLine, { bottom: `${(target / top) * 100}%`, borderColor: theme.textSecondary }]} /> : null}
                <View style={[styles.bar, { height: `${(d.nutrients.kcal / top) * 100}%`, backgroundColor: colour }]} />
              </View>
              <ThemedText type="smallBold" style={d.day === now ? { color: theme.tint } : undefined}>
                {WEEK_DAY_LABEL[d.weekday as WeekDay]}
              </ThemedText>
              <ThemedText style={styles.dayIcon}>{d.cheat ? '🎉' : d.meatFree ? '🌱' : d.meals.some((m) => m.fish) ? '🐟' : ' '}</ThemedText>
            </Pressable>
          );
        })}
      </View>
      <ThemedText type="small" themeColor="textSecondary">
        {kcalGoal ? 'The dashed line is your energy goal for the meals planned that day; ▲ is well over it. ' : ''}🎉 cheat day · 🌱 meat-free · 🐟 fish. Tap
        a day to see its meals.
      </ThemedText>
      {selected ? <DayMeals day={selected} /> : null}
    </Section>
  );
}

function DayMeals({ day }: { day: DietDay }) {
  const theme = useTheme();
  if (!day.meals.length)
    return (
      <ThemedText type="small" themeColor="textSecondary">
        Nothing planned on {weekdayName(day.weekday)}.
      </ThemedText>
    );
  return (
    <View style={[styles.dayMeals, { borderTopColor: theme.border }]}>
      <ThemedText type="smallBold">
        {weekdayName(day.weekday)}
        {day.cheat ? ' · cheat day, limits are off' : ''}
      </ThemedText>
      {day.meals.map((m) => (
        <MealLine key={m.id} meal={m} />
      ))}
      <ThemedText type="small" themeColor="textSecondary">
        {fmt(day.vegPortions)} portions of fruit and veg · {fmt(day.nutrients.protein)} g protein · {fmt(day.nutrients.salt)} g salt
      </ThemedText>
    </View>
  );
}

function MealLine({ meal }: { meal: DietMealFacts }) {
  const mark = useMarkMeal();
  const set = (next: 'treat' | 'skipped') => mark.mutate({ mealId: meal.id, mark: meal.mark === next ? null : next });
  return (
    <View style={styles.mealLine}>
      <View style={styles.flex}>
        <ThemedText style={meal.mark === 'skipped' ? styles.struck : undefined}>
          {meal.title}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {SLOT_LABEL[meal.slot]}
          {meal.kcal !== null ? ` · ${meal.kcal} kcal` : ' · no recipe, not estimated'}
          {meal.limits.length ? ` · ${meal.limits.map((l) => l.replace('-', ' ')).join(', ')}` : ''}
        </ThemedText>
      </View>
      <View style={styles.markRow}>
        <Chip label="🍰 Treat" role="checkbox" selected={meal.mark === 'treat'} onPress={() => set('treat')} accessibilityLabel={`${meal.title}: a treat`} />
        <Chip label="Skip" role="checkbox" selected={meal.mark === 'skipped'} onPress={() => set('skipped')} accessibilityLabel={`${meal.title}: I'm not eating this`} />
      </View>
    </View>
  );
}

function Plants({ data }: { data: HealthWeek }) {
  const theme = useTheme();
  const c = useStatusColours();
  const aim = data.goals.weekly.plants ?? 30;
  const { points, names } = data.week.plants;
  if (!names.length) return null;
  return (
    <Section
      title="Plants this week"
      aside={
        <ThemedText type="small">
          {plantsLabel(points)}
          <ThemedText type="small" themeColor="textSecondary">
            {' '}
            of {aim}
          </ThemedText>
        </ThemedText>
      }>
      <Meter value={points} max={aim} colour={points >= aim ? c.good : theme.tint} />
      <NameChips names={names} />
      <ThemedText type="small" themeColor="textSecondary">
        Veg, fruit, grains, beans, nuts and seeds each count once a week; herbs and spices a quarter.
      </ThemedText>
    </Section>
  );
}

/** The last eight weeks: goals on track, as small bars, and the streak of weeks within limits. */
function Trend({ trend }: { trend: HealthTrend }) {
  const theme = useTheme();
  const weeks = trend.weeks;
  if (!weeks.some((w) => w.meals)) return null;
  return (
    <Section
      title="Recent weeks"
      aside={
        trend.streak > 1 ? (
          <ThemedText type="small">🔥 {trend.streak} weeks within your limits</ThemedText>
        ) : null
      }>
      <View style={styles.trend}>
        {weeks.map((w) => {
          const share = w.of ? w.met / w.of : 0;
          return (
            <View key={w.from} style={styles.trendCol} accessibilityLabel={`Week of ${w.from}: ${w.met} of ${w.of} on track, ${w.plants} plants`}>
              <ThemedText type="small" themeColor="textSecondary">
                {w.meals ? plantsLabel(w.plants) : ''}
              </ThemedText>
              <View style={[styles.trendTrack, { backgroundColor: theme.backgroundSelected }]}>
                <View style={[styles.trendBar, { height: `${share * 100}%`, backgroundColor: theme.tint }]} />
              </View>
              <ThemedText type="small" themeColor="textSecondary">
                {w.from.slice(8)}/{w.from.slice(5, 7)}
              </ThemedText>
            </View>
          );
        })}
      </View>
      <ThemedText type="small" themeColor="textSecondary">
        Bars: share of goals on track each week. Numbers: plants that week. Measured against today&apos;s goals.
      </ThemedText>
    </Section>
  );
}

/** Goals others in the household chose to share, so whoever cooks can keep them in mind. */
function Family({ data }: { data: HealthWeek }) {
  if (!data.family.length) return null;
  return (
    <Section title="Cooking for the family">
      <ThemedText type="small" themeColor="textSecondary">
        Goals people chose to share with the household. Only the goals: how their week is going stays with them.
      </ThemedText>
      {data.family.map((f) => (
        <View key={f.userId} style={styles.family}>
          <ThemedText type="smallBold">
            {f.name}
            {f.goals.cheat.days.length ? (
              <ThemedText type="small" themeColor="textSecondary">
                {' '}
                · cheat day {f.goals.cheat.days.map((d) => weekdayName(d)).join(' and ')}
              </ThemedText>
            ) : null}
          </ThemedText>
          {goalsSummary(f.goals).slice(0, 6).map((line) => (
            <ThemedText key={line} type="small" themeColor="textSecondary">
              {line}
            </ThemedText>
          ))}
        </View>
      ))}
    </Section>
  );
}

function Footer({ data }: { data: HealthWeek }) {
  const { coverage } = data.week;
  const read = coverage.ingredients ? Math.round((coverage.ingredientsRead / coverage.ingredients) * 100) : 0;
  const unestimated = coverage.meals - coverage.estimated;
  return (
    <View style={styles.footer}>
      {data.hasGoals ? <Button kind="secondary" title="Edit goals, limits and cheat days" onPress={() => router.push('/health/goals')} /> : null}
      <ThemedText type="small" themeColor="textSecondary">
        Estimated on your server from {coverage.estimated} {coverage.estimated === 1 ? 'recipe' : 'recipes'}
        {coverage.ingredients ? ` (${read}% of ingredients read)` : ''}
        {unestimated > 0 ? `; ${unestimated} ${unestimated === 1 ? 'meal has' : 'meals have'} no recipe, so only count for limits and variety` : ''}.
        Typical values, not medical advice. Week of {data.week.from} to {addDays(data.week.from, 6)}.
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  headline: { gap: Spacing.three },
  headRow: { flexDirection: 'row', gap: Spacing.three, alignItems: 'center' },
  headTitle: { fontSize: 22, lineHeight: 28 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.one, marginTop: Spacing.two },
  badge: { borderWidth: 1, borderRadius: 999, paddingHorizontal: Spacing.two, paddingVertical: 2 },
  note: { borderRadius: 12, padding: Spacing.two },
  presets: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  preset: { flexGrow: 1, flexBasis: 150, borderWidth: 1, borderRadius: 14, padding: Spacing.three, gap: Spacing.one },
  presetEmoji: { fontSize: 24, lineHeight: 30 },
  dayBars: { flexDirection: 'row', gap: Spacing.one, alignItems: 'flex-end' },
  dayCol: { flex: 1, alignItems: 'center', gap: 2 },
  kcal: { fontSize: 11 },
  barTrack: { width: '100%', height: 120, justifyContent: 'flex-end', alignItems: 'center', borderRadius: 6, position: 'relative' },
  bar: { width: 14, borderTopLeftRadius: 4, borderTopRightRadius: 4, minHeight: 0 },
  targetLine: { position: 'absolute', left: 2, right: 2, borderTopWidth: 2, borderStyle: 'dashed' },
  dayIcon: { fontSize: 14, lineHeight: 18 },
  dayMeals: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: Spacing.two, gap: Spacing.two },
  mealLine: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, flexWrap: 'wrap' },
  markRow: { flexDirection: 'row', gap: Spacing.one },
  struck: { textDecorationLine: 'line-through', opacity: 0.6 },
  trend: { flexDirection: 'row', gap: Spacing.one, alignItems: 'flex-end' },
  trendCol: { flex: 1, alignItems: 'center', gap: 2 },
  trendTrack: { width: 16, height: 64, borderRadius: 4, justifyContent: 'flex-end', overflow: 'hidden' },
  trendBar: { width: 16, borderRadius: 4 },
  family: { gap: 2, paddingTop: Spacing.one },
  footer: { gap: Spacing.two, paddingBottom: Spacing.four },
});
