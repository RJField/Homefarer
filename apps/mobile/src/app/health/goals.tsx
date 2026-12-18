import {
  applyPreset, DAILY_TARGET_INFO, DAILY_TARGETS, DIET_PRESETS, LIMIT_INFO, LIMIT_KEYS, WEEK_DAY_LABEL, WEEK_DAYS,
  WEEKLY_AIM_INFO, WEEKLY_AIMS, type DietGoals, type GoalInfo, type LimitKey,
} from '@homefarer/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { fmt, Section } from '@/components/health';
import { ThemedText } from '@/components/themed-text';
import { Button, Chip, ErrorText, Loading, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useClearHealthGoals, useHealthGoals, useIsOnline, useSaveHealthGoals } from '@/lib/queries';
import { RequireSession } from '@/lib/session';

export default function HealthGoalsScreen() {
  return (
    <RequireSession>
      <Load />
    </RequireSession>
  );
}

function Load() {
  const goals = useHealthGoals();
  if (goals.isPending) return <Loading />;
  if (!goals.data)
    return (
      <Screen>
        <ErrorText error={goals.error ?? 'Could not load your goals'} />
      </Screen>
    );
  return <Editor initial={goals.data.goals} saved={goals.data.hasGoals} />;
}

/** Daily targets, weekly aims, limits, cheat days and treats, and who sees them. */
function Editor({ initial, saved }: { initial: DietGoals; saved: boolean }) {
  const online = useIsOnline();
  const [goals, setGoals] = useState<DietGoals>(initial);
  const save = useSaveHealthGoals();
  const clear = useClearHealthGoals();
  const edit = (change: Partial<DietGoals>) => setGoals((g) => ({ ...g, preset: null, ...change }));

  return (
    <Screen>
      <Section title="Start from">
        <View style={styles.row}>
          {DIET_PRESETS.map((p) => (
            <Chip key={p.key} label={`${p.emoji} ${p.label}`} selected={goals.preset === p.key} onPress={() => setGoals(applyPreset(goals, p.key))} />
          ))}
        </View>
        <ThemedText type="small" themeColor="textSecondary">
          {DIET_PRESETS.find((p) => p.key === goals.preset)?.blurb ?? 'Your own mix. Pick a starting point to replace the numbers below.'}
        </ThemedText>
      </Section>

      <Section title="Every day">
        <ThemedText type="small" themeColor="textSecondary">
          For a whole day. On a day with only dinner planned, dinner is measured against its share.
        </ThemedText>
        {DAILY_TARGETS.map((key) => (
          <Stepper
            key={key}
            info={DAILY_TARGET_INFO[key]}
            value={goals.daily[key]}
            fallback={DEFAULTS[key]}
            onChange={(v) => edit({ daily: { ...goals.daily, [key]: v } })}
          />
        ))}
      </Section>

      <Section title="Every week">
        {WEEKLY_AIMS.map((key) => (
          <Stepper
            key={key}
            info={WEEKLY_AIM_INFO[key]}
            value={goals.weekly[key]}
            fallback={DEFAULTS[key]}
            onChange={(v) => edit({ weekly: { ...goals.weekly, [key]: v } })}
          />
        ))}
      </Section>

      <Section title="Limits">
        <ThemedText type="small" themeColor="textSecondary">
          At most this many meals a week. Cheat days and treats don&apos;t count.
        </ThemedText>
        {LIMIT_KEYS.map((key) => (
          <Stepper
            key={key}
            info={{ ...LIMIT_INFO[key], direction: 'max', unit: 'a week' }}
            value={goals.limits[key] ?? null}
            fallback={2}
            onChange={(v) => {
              const limits = { ...goals.limits };
              if (v === null) delete limits[key as LimitKey];
              else limits[key as LimitKey] = v;
              edit({ limits });
            }}
          />
        ))}
      </Section>

      <Section title="Cheat days and treats 🎉">
        <ThemedText type="small" themeColor="textSecondary">
          Up to two days a week when limits take a break. Guilt-free: they still show, just don&apos;t count.
        </ThemedText>
        <View style={styles.row}>
          {WEEK_DAYS.map((d) => {
            const on = goals.cheat.days.includes(d);
            return (
              <Chip
                key={d}
                label={WEEK_DAY_LABEL[d]}
                role="checkbox"
                selected={on}
                onPress={() => {
                  const days = on ? goals.cheat.days.filter((x) => x !== d) : [...goals.cheat.days, d].slice(-2).sort();
                  setGoals((g) => ({ ...g, cheat: { ...g.cheat, days } }));
                }}
              />
            );
          })}
        </View>
        <Stepper
          info={{ label: 'Treat meals', direction: 'max', unit: 'a week', range: [0, 7], step: 1, emoji: '🍰', why: 'Mark any planned meal as a treat on the Health tab, on any day.' }}
          value={goals.cheat.treats || null}
          fallback={1}
          onChange={(v) => setGoals((g) => ({ ...g, cheat: { ...g.cheat, treats: v ?? 0 } }))}
        />
        <View style={styles.row}>
          <Chip
            label="Limits only"
            selected={!goals.cheat.skipTargets}
            onPress={() => setGoals((g) => ({ ...g, cheat: { ...g.cheat, skipTargets: false } }))}
          />
          <Chip
            label="Limits and daily targets"
            selected={goals.cheat.skipTargets}
            onPress={() => setGoals((g) => ({ ...g, cheat: { ...g.cheat, skipTargets: true } }))}
          />
        </View>
        <ThemedText type="small" themeColor="textSecondary">
          {goals.cheat.skipTargets
            ? "Cheat days and treats also stay out of energy, salt and the other daily numbers."
            : 'Cheat days and treats still count towards energy, salt and the other daily numbers.'}
        </ThemedText>
      </Section>

      <Section title="Who sees your goals">
        <View style={styles.row}>
          <Chip label="🔒 Just me" selected={goals.share === 'private'} onPress={() => setGoals((g) => ({ ...g, share: 'private' }))} />
          <Chip label="👪 My household" selected={goals.share === 'household'} onPress={() => setGoals((g) => ({ ...g, share: 'household' }))} />
        </View>
        <ThemedText type="small" themeColor="textSecondary">
          {goals.share === 'household'
            ? 'Everyone in your household sees your goals and cheat days on their Health tab, so whoever cooks can keep them in mind. Your week, numbers and treats stay private.'
            : 'Only you see your goals, your week and your treats.'}
        </ThemedText>
      </Section>

      <ErrorText error={save.error ?? clear.error} />
      <Button
        title={saved ? 'Save goals' : 'Start with these goals'}
        disabled={!online}
        busy={save.isPending}
        onPress={() => save.mutate(goals, { onSuccess: () => router.back() })}
      />
      {saved ? (
        <Button kind="danger" title="Forget my goals" busy={clear.isPending} onPress={() => clear.mutate(undefined, { onSuccess: () => router.back() })} />
      ) : null}
      <ThemedText type="small" themeColor="textSecondary" style={styles.footer}>
        A guide for everyday cooking, not medical advice. If a doctor or dietitian gave you targets, use theirs.
      </ThemedText>
    </Screen>
  );
}

/** Where a goal starts when it's switched on. */
const DEFAULTS: Record<string, number> = {
  kcal: 2000, protein: 60, fibre: 30, vegPortions: 5, salt: 6, sugar: 90, satFat: 20, plants: 30, fishMeals: 2, meatFreeDays: 2, legumeMeals: 2,
};

/** A goal that's off, or on with a number to nudge up and down. */
function Stepper({ info, value, fallback, onChange }: { info: GoalInfo; value: number | null; fallback: number; onChange: (v: number | null) => void }) {
  const theme = useTheme();
  const on = value !== null;
  const [lo, hi] = info.range;
  const nudge = (d: number) => onChange(Math.min(hi, Math.max(lo, Math.round(((value ?? fallback) + d) * 10) / 10)));
  return (
    <View style={[styles.stepper, { borderTopColor: theme.border }]}>
      <View style={styles.flex}>
        <ThemedText type="smallBold">
          {info.emoji} {info.label}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {info.why}
        </ThemedText>
      </View>
      {on ? (
        <View style={styles.controls}>
          <Round label="−" onPress={() => nudge(-info.step)} a11y={`Less ${info.label}`} />
          <View style={styles.value}>
            <ThemedText type="smallBold">
              {info.direction === 'max' ? '≤ ' : '≥ '}
              {fmt(value)}
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {info.unit}
            </ThemedText>
          </View>
          <Round label="+" onPress={() => nudge(info.step)} a11y={`More ${info.label}`} />
          <Round label="×" onPress={() => onChange(null)} a11y={`Turn off ${info.label}`} />
        </View>
      ) : (
        <Chip label="Off" selected={false} role="button" onPress={() => onChange(Math.min(hi, Math.max(lo, fallback)))} accessibilityLabel={`Turn on ${info.label}`} />
      )}
    </View>
  );
}

function Round({ label, onPress, a11y }: { label: string; onPress: () => void; a11y: string }) {
  const theme = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={a11y} style={[styles.round, { borderColor: theme.border }]}>
      <ThemedText type="smallBold">{label}</ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.one },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: Spacing.two },
  controls: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  value: { minWidth: 64, alignItems: 'center' },
  round: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  footer: { paddingBottom: Spacing.four },
});
