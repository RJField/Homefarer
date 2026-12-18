import { cookFromPantry, daysLeft, formatAmount, USE_SOON_DAYS, useByLabel } from '@homefarer/shared';
import { Link } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { today } from '@/lib/dates';
import { usePantry, useRecipes } from '@/lib/queries';

/**
 * Home's nudge about food that's about to go off, with the recipe that uses
 * most of it. Shows only when something in the pantry has a use-by in the
 * next few days, so it's never one more empty card.
 */
export function UseSoonCard() {
  const theme = useTheme();
  const pantry = usePantry();
  const recipes = useRecipes();
  const now = today();
  const soon = (pantry.data ?? [])
    .filter((i) => i.inStock && i.useBy && daysLeft(i.useBy, now) <= USE_SOON_DAYS)
    .sort((a, b) => a.useBy!.localeCompare(b.useBy!));
  if (soon.length === 0) return null;
  const idea = cookFromPantry(recipes.data ?? [], pantry.data ?? [], soon.map((s) => s.name)).find((r) => r.usesSoon.length > 0);

  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <ThemedText type="smallBold" style={styles.flex}>
          Use soon
        </ThemedText>
        <Link href="/pantry" asChild>
          <Pressable accessibilityRole="link">
            <ThemedText type="small" themeColor="tint">
              Pantry ›
            </ThemedText>
          </Pressable>
        </Link>
      </View>
      {soon.slice(0, 4).map((i) => {
        const amount = formatAmount(i.quantity, i.unit);
        const past = daysLeft(i.useBy!, now) <= 0;
        return (
          <View key={i.id} style={[styles.row, { borderTopColor: theme.border }]}>
            <ThemedText style={styles.flex} numberOfLines={1}>
              {amount ? `${amount} ` : ''}
              {i.name}
            </ThemedText>
            <ThemedText type="small" themeColor={past ? 'danger' : 'textSecondary'}>
              {useByLabel(i.useBy!, now)}
            </ThemedText>
          </View>
        );
      })}
      {idea ? (
        <Link href={{ pathname: '/recipes/[id]', params: { id: idea.recipe.id } }} asChild>
          <Pressable accessibilityRole="link" style={styles.idea}>
            <ThemedText type="small" themeColor="textSecondary">
              Uses up {idea.usesSoon.join(', ')}
              {idea.missing.length === 0 ? ', and everything else is at home' : ''}:
            </ThemedText>
            <ThemedText type="smallBold" themeColor="tint">
              {idea.recipe.title} ›
            </ThemedText>
          </Pressable>
        </Link>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: Spacing.two },
  head: { flexDirection: 'row', alignItems: 'center' },
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: Spacing.two },
  idea: { gap: 2, paddingTop: Spacing.one },
});
