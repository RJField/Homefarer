import { dietGroup, type DietaryNeeds } from '@homefarer/shared';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import type { PersonConflict } from '@/lib/api';
import { useMe } from '@/lib/queries';

/** "Gluten-free, peanut allergy, no mushrooms · prefers: vegetarian". Empty when they picked nothing. */
export function dietarySummary(needs: DietaryNeeds | undefined): string {
  if (!needs) return '';
  const name = (g: { key: string }) => dietGroup(g.key)?.label ?? g.key;
  const musts = [...needs.groups.filter((g) => g.strict).map(name), ...needs.ingredients.filter((i) => i.strict).map((i) => `no ${i.name}`)];
  const prefs = [...needs.groups.filter((g) => !g.strict).map(name), ...needs.ingredients.filter((i) => !i.strict).map((i) => `no ${i.name}`)];
  return [musts.join(', '), prefs.length ? `prefers: ${prefs.join(', ')}` : ''].filter(Boolean).join(' · ');
}

const what = (c: PersonConflict) =>
  `${c.group ? c.label : c.label.toLowerCase()}${c.ingredients.length && c.ingredients[0] !== c.label ? ` (${c.ingredients.join(', ')})` : ''}`;

/**
 * Who a meal or recipe clashes with, and why. Musts get their own line,
 * marked and in the warning colour ("Sam can't have gluten (soy sauce)");
 * preferences are quieter ("Alex would rather not have mushrooms").
 */
export function ConflictNotes({ conflicts }: { conflicts: PersonConflict[] }) {
  const me = useMe();
  if (conflicts.length === 0) return null;
  const people = [...new Set(conflicts.map((c) => c.userId))];
  const lines = (strict: boolean) =>
    people.flatMap((id) => {
      const theirs = conflicts.filter((c) => c.userId === id && c.strict === strict);
      if (theirs.length === 0) return [];
      const who = id === me.data?.user.id ? 'You' : theirs[0]!.name;
      const text = `${who} ${strict ? "can't have" : 'would rather not have'} ${theirs.map(what).join(', ')}`;
      return [{ key: `${id}-${strict}`, strict, text }];
    });
  return (
    <View style={styles.notes}>
      {[...lines(true), ...lines(false)].map((l) => (
        <ThemedText key={l.key} type="small" themeColor={l.strict ? 'danger' : 'textSecondary'}>
          {l.strict ? '⚠ ' : '• '}
          {l.text}
        </ThemedText>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  notes: { gap: 2 },
});
