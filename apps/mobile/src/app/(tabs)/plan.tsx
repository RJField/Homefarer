import { mealTimesLabel, plansDay } from '@homefarer/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ClearPastMeals } from '@/components/clear-past-meals';
import { DietNuggetsCard } from '@/components/diet-nuggets-card';
import { ConflictNotes } from '@/components/dietary';
import { mealChoresLabel } from '@/components/meal-chores';
import { ThemedText } from '@/components/themed-text';
import { Card, ErrorText, Loading, Screen } from '@/components/ui';
import { daysToShow, WeekBar } from '@/components/week-bar';
import { Spacing } from '@/constants/theme';
import { useNow } from '@/hooks/use-now';
import { useTheme } from '@/hooks/use-theme';
import { type Meal } from '@/lib/api';
import { addDays, longDay, SLOT_LABEL, today, weekStart } from '@/lib/dates';
import { useMe, useMealPlan, useMealTimes } from '@/lib/queries';
import { RequireSession } from '@/lib/session';

export default function PlanScreen() {
  return (
    <RequireSession>
      <Plan />
    </RequireSession>
  );
}

/** The week's meals. Family events have their own tab in the Living room. */
function Plan() {
  const theme = useTheme();
  useNow(); // keeps "Today" on the right day while the tab stays open
  const [start, setStart] = useState(() => weekStart(today()));
  const end = addDays(start, 6);
  const plan = useMealPlan(start, end);
  const times = useMealTimes();
  const household = useMe().data?.households[0];
  const now = today();
  const has = (d: string) => Boolean(plan.data?.some((m) => m.day === d));
  // This week starts from today. From then on, the days the household plans and any day with a meal on it
  // anyway; an earlier week shows only the days that had meals.
  const days = daysToShow(start).filter((d) => has(d) || (d >= now && plansDay(times, d)));
  const fewer = times.days.length < 7 || times.slots.length < 3;

  return (
    <Screen>
      <WeekBar start={start} onChange={setStart} />

      {/* Notes on the coming week's food, beside the plan they're about. Only from today on, so this week only. */}
      {start === weekStart(now) ? <DietNuggetsCard household={household} wide={false} /> : null}
      {/* Groceries still on the list for meals already gone: shows only when there are some. */}
      {start <= weekStart(now) ? <ClearPastMeals /> : null}
      {fewer ? (
        <ThemedText type="small" themeColor="textSecondary">
          Planning {mealTimesLabel(times).toLowerCase()}. Change it in{' '}
          <ThemedText type="small" style={{ color: theme.tint }} onPress={() => router.push('/meal-settings')} accessibilityRole="link">
            Meal settings
          </ThemedText>
          .
        </ThemedText>
      ) : null}
      {plan.isPending ? <Loading /> : <ErrorText error={plan.error} />}
      {plan.data && days.length === 0 ? (
        <ThemedText type="small" themeColor="textSecondary">
          No meals were planned that week.
        </ThemedText>
      ) : null}
      {plan.data
        ? days.map((day) => {
            const meals = plan.data.filter((m) => m.day === day);
            const heading = day === now ? `Today, ${longDay(day)}` : longDay(day);
            const past = day < now;
            return (
              <Card key={day} style={past ? styles.past : undefined}>
                <ThemedText type="smallBold" style={day === now ? { color: theme.tint } : undefined}>
                  {heading}
                </ThemedText>
                {meals.map((m) => (
                  <MealRow key={m.id} meal={m} />
                ))}
                {past ? null : (
                  <View style={styles.addRow}>
                    <AddLink label="+ Meal" onPress={() => router.push({ pathname: '/plan/add', params: { day } })} />
                  </View>
                )}
              </Card>
            );
          })
        : null}
    </Screen>
  );
}

function MealRow({ meal }: { meal: Meal }) {
  const me = useMe();
  const chores = mealChoresLabel(meal, me.data?.households[0], me.data?.user.id);
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/plan/meal', params: { id: meal.id, day: meal.day } })}
      style={styles.mealRow}
      accessibilityRole="button"
      accessibilityLabel={`${meal.title}, open`}>
      <ThemedText type="small" themeColor="textSecondary" style={styles.slot}>
        {SLOT_LABEL[meal.slot]}
      </ThemedText>
      <View style={styles.flex}>
        <ThemedText>{meal.title}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          Serves {meal.servings}
          {meal.listedAt ? ' · on the grocery list' : ''}
          {meal.shared ? '' : ' · only you'}
        </ThemedText>
        {chores ? (
          <ThemedText type="small" themeColor={meal.cook?.assigneeId === null || meal.cleanUp?.assigneeId === null ? 'secondary' : 'textSecondary'}>
            {chores}
          </ThemedText>
        ) : null}
        <ConflictNotes conflicts={meal.conflicts ?? []} />
      </View>
      <ThemedText themeColor="textSecondary">›</ThemedText>
    </Pressable>
  );
}

function AddLink({ label, onPress }: { label: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={[styles.add, { borderColor: theme.border }]}>
      <ThemedText type="smallBold" style={{ color: theme.tint }}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  past: { opacity: 0.65 },
  addRow: { flexDirection: 'row', gap: Spacing.two, flexWrap: 'wrap' },
  add: { borderWidth: 1, borderStyle: 'dashed', borderRadius: 999, paddingVertical: Spacing.one, paddingHorizontal: Spacing.three, minHeight: 36, justifyContent: 'center' },
  mealRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingVertical: Spacing.one },
  slot: { width: 72 },
  flex: { flex: 1 },
});
