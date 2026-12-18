import {
  MEAL_DAY_PRESETS, MEAL_SLOTS, mealDaysLabel, mealTimesLabel, WEEK_DAY_LABEL, WEEK_DAYS, type MealSlot, type MealTimes, type WeekDay,
} from '@homefarer/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Card, Chip, ErrorText } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { settingsKeeper } from '@/lib/onboarding';
import { api, type Household, type Me } from '@/lib/api';
import { SLOT_LABEL } from '@/lib/dates';
import { keys } from '@/lib/queries';

/**
 * Which meals the household plans: on which days, and which of breakfast,
 * lunch and dinner. The plan, Home and the add-a-meal screens then only offer
 * those. The owner changes it; everyone else sees what's set. At least one day and one meal
 * always stay on. Meals already planned outside the choice still show.
 */
export function MealTimesCard({ household }: { household: Household }) {
  const qc = useQueryClient();
  const [error, setError] = useState<unknown>(null);
  const canChange = household.role === 'owner';
  const times = household.mealTimes;

  async function save(next: MealTimes) {
    setError(null);
    // Shown straight away; put back if the server says no.
    const before = qc.getQueryData<Me>(keys.me);
    qc.setQueryData<Me>(keys.me, (me) =>
      me && { ...me, households: me.households.map((h) => (h.id === household.id ? { ...h, mealTimes: next } : h)) },
    );
    try {
      await api.setMealTimes(household.id, next);
    } catch (e) {
      qc.setQueryData(keys.me, before);
      setError(e);
    } finally {
      await qc.invalidateQueries({ queryKey: keys.me });
    }
  }

  const setDays = (days: readonly WeekDay[]) => save({ ...times, days: WEEK_DAYS.filter((d) => days.includes(d)) });
  const toggleDay = (d: WeekDay) => {
    const on = times.days.includes(d);
    if (on && times.days.length === 1) return; // At least one day.
    setDays(on ? times.days.filter((x) => x !== d) : [...times.days, d]);
  };
  const toggleSlot = (s: MealSlot) => {
    const on = times.slots.includes(s);
    if (on && times.slots.length === 1) return; // At least one meal.
    save({ ...times, slots: MEAL_SLOTS.filter((x) => (x === s ? !on : times.slots.includes(x))) });
  };
  const preset = mealDaysLabel(times.days);

  return (
    <Card>
      <ThemedText type="smallBold">Meals we plan</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        {mealTimesLabel(times)}. The meal plan and Home only show these.
      </ThemedText>
      {canChange ? (
        <>
          <ThemedText type="small" themeColor="textSecondary" style={styles.label}>
            Days
          </ThemedText>
          <View style={styles.chips}>
            {MEAL_DAY_PRESETS.map((p) => (
              <Chip key={p.key} label={p.label} selected={preset === p.label} onPress={() => setDays(p.days)} />
            ))}
          </View>
          <View style={styles.chips}>
            {WEEK_DAYS.map((d) => (
              <Chip key={d} role="checkbox" label={WEEK_DAY_LABEL[d]} selected={times.days.includes(d)} onPress={() => toggleDay(d)} />
            ))}
          </View>
          <ThemedText type="small" themeColor="textSecondary" style={styles.label}>
            Meals
          </ThemedText>
          <View style={styles.chips}>
            {MEAL_SLOTS.map((s) => (
              <Chip key={s} role="checkbox" label={SLOT_LABEL[s]} selected={times.slots.includes(s)} onPress={() => toggleSlot(s)} />
            ))}
          </View>
        </>
      ) : (
        <ThemedText type="small" themeColor="textSecondary">
          {settingsKeeper(household)} can change this.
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
