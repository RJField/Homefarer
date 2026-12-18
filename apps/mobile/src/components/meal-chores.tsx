import { DEFAULT_MEAL_CHORES, type MealChoreSettings } from '@homefarer/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, ErrorText } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { settingsKeeper } from '@/lib/onboarding';
import { api, type Household, type Meal, type MealChoreSlot, type Me } from '@/lib/api';
import { keys, useMe } from '@/lib/queries';

/**
 * Cooking as a chore. Each meal on the household plan has a slot for who
 * cooks it, and, if the household wants, who cleans up after. Behind each
 * slot is an ordinary chore, so it shows on that person's Chores tab and in
 * their Google calendar.
 */

function firstName(name: string) {
  return name.split(' ')[0] ?? name;
}

/** "Sam cooks", "Needs a cook", with clean-up after it when there's a slot. Null for meals without slots. */
export function mealChoresLabel(meal: Meal, household: Household | undefined, myId: string | undefined): string | null {
  const who = (slot: MealChoreSlot) => {
    if (!slot.assigneeId) return null;
    if (slot.assigneeId === myId) return 'you';
    const m = household?.members.find((x) => x.userId === slot.assigneeId);
    return m ? firstName(m.name) : 'someone';
  };
  const parts = [];
  if (meal.cook) {
    const name = who(meal.cook);
    parts.push(name ? `${name === 'you' ? 'You cook' : `${name} cooks`}` : 'Needs a cook');
  }
  if (meal.cleanUp) {
    const name = who(meal.cleanUp);
    parts.push(name ? `${name === 'you' ? 'you clean up' : `${name} cleans up`}` : 'needs someone to clean up');
  }
  if (parts.length === 0) return null;
  const text = parts.join(', ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** On a meal: who cooks and who cleans up, and a way to take a slot (or, for adults, give it to someone). */
export function MealChoresCard({ meal }: { meal: Meal }) {
  const me = useMe();
  const household = me.data?.households[0];
  if (!household || (!meal.cook && !meal.cleanUp)) return null;
  return (
    <Card>
      {meal.cook ? <SlotPicker label="Who's cooking" slot={meal.cook} household={household} myId={me.data!.user.id} /> : null}
      {meal.cleanUp ? <SlotPicker label="Who cleans up after" slot={meal.cleanUp} household={household} myId={me.data!.user.id} /> : null}
      <ThemedText type="small" themeColor="textSecondary">
        It goes on their Chores tab and into their Google calendar, if they connected it.
      </ThemedText>
    </Card>
  );
}

function SlotPicker({ label, slot, household, myId }: { label: string; slot: MealChoreSlot; household: Household; myId: string }) {
  const qc = useQueryClient();
  const adult = household.role !== 'child';
  const done = () => Promise.all([qc.invalidateQueries({ queryKey: keys.plan }), qc.invalidateQueries({ queryKey: keys.chores })]);
  const change = useMutation({
    mutationFn: (to: string | null) => {
      if (adult) return api.updateChore(slot.choreId, { assigneeId: to });
      return to === myId ? api.takeChore(slot.choreId) : api.letGoOfChore(slot.choreId);
    },
    onSuccess: done,
  });
  const current = change.isPending ? change.variables : slot.assigneeId;
  const person = household.members.find((m) => m.userId === current);

  return (
    <View style={styles.slot}>
      <ThemedText type="smallBold">{label}</ThemedText>
      {adult ? (
        <View style={styles.chips}>
          {household.members.map((m) => (
            <Chip
              key={m.userId}
              label={m.userId === myId ? `${firstName(m.name)} (me)` : firstName(m.name)}
              selected={current === m.userId}
              onPress={() => change.mutate(current === m.userId ? null : m.userId)}
            />
          ))}
          <Chip label="Nobody yet" selected={current === null} onPress={() => change.mutate(null)} />
        </View>
      ) : (
        <View style={styles.row}>
          <ThemedText type="small" themeColor="textSecondary" style={styles.flex}>
            {current === myId ? 'You do' : person ? `${person.name} does` : 'Nobody yet'}
          </ThemedText>
          {current === null ? <Button title="I'll do it" onPress={() => change.mutate(myId)} busy={change.isPending} /> : null}
          {current === myId ? <Button kind="secondary" title="Let go" onPress={() => change.mutate(null)} busy={change.isPending} /> : null}
        </View>
      )}
      <ErrorText error={change.error} />
    </View>
  );
}

/** Household setting: whether meals need a cook, and someone to clean up after. The owner changes it. */
export function MealChoresSettingCard({ household }: { household: Household }) {
  const qc = useQueryClient();
  const [error, setError] = useState<unknown>(null);
  const canChange = household.role === 'owner';
  const settings = household.mealChores ?? DEFAULT_MEAL_CHORES;

  async function save(next: MealChoreSettings) {
    setError(null);
    const before = qc.getQueryData<Me>(keys.me);
    qc.setQueryData<Me>(keys.me, (me) =>
      me && { ...me, households: me.households.map((h) => (h.id === household.id ? { ...h, mealChores: next } : h)) },
    );
    try {
      await api.setMealChores(household.id, next);
    } catch (e) {
      qc.setQueryData(keys.me, before);
      setError(e);
    } finally {
      await Promise.all([qc.invalidateQueries({ queryKey: keys.me }), qc.invalidateQueries({ queryKey: keys.plan }), qc.invalidateQueries({ queryKey: keys.chores })]);
    }
  }

  return (
    <Card>
      <ThemedText type="smallBold">Cooking as a chore</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        Every meal on the plan gets a slot for who cooks it, so the week's cooking is shared out like any chore.
        {settings.cleanUp ? ' Cleaning up after is its own chore.' : ''}
      </ThemedText>
      {canChange ? (
        <View style={styles.chips}>
          <Chip role="checkbox" label="Someone cooks" selected={settings.cook} onPress={() => save({ ...settings, cook: !settings.cook })} />
          <Chip
            role="checkbox"
            label="Someone cleans up after"
            selected={settings.cleanUp}
            onPress={() => save({ ...settings, cleanUp: !settings.cleanUp })}
          />
        </View>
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
  slot: { gap: Spacing.two },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  flex: { flex: 1 },
});
