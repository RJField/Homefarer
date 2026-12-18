import { recipeNutrition, type MealSlot, type Nutrients, type NutritionIngredient } from '@homefarer/shared';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { LogMealCard } from '@/components/log-meal-card';
import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

const ROWS: { key: keyof Nutrients; label: string; unit: string; sub?: boolean }[] = [
  { key: 'kcal', label: 'Energy', unit: 'kcal' },
  { key: 'protein', label: 'Protein', unit: 'g' },
  { key: 'carbs', label: 'Carbohydrate', unit: 'g' },
  { key: 'sugar', label: 'of which sugars', unit: 'g', sub: true },
  { key: 'fat', label: 'Fat', unit: 'g' },
  { key: 'satFat', label: 'of which saturates', unit: 'g', sub: true },
  { key: 'fibre', label: 'Fibre', unit: 'g' },
  { key: 'salt', label: 'Salt', unit: 'g' },
];

/**
 * What's in one serving of a recipe, estimated on the device from the
 * ingredient list and the built-in food table (USDA reference values). It
 * says plainly that it's an estimate, how much of the recipe it could read,
 * and, opened up, how it read each ingredient. With `log`, a card to add the
 * meal to Apple Health or Health Connect follows it.
 */
export function NutritionCard({
  ingredients,
  servings,
  log,
}: {
  ingredients: NutritionIngredient[];
  servings: number;
  log?: { name: string; source: string; planned?: { day: string; slot: MealSlot } };
}) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const n = useMemo(() => recipeNutrition(ingredients, servings), [ingredients, servings]);
  const { read, of, missing } = n.coverage;
  if (!of || !read) return null;
  const p = n.perServing;
  const highlights = [
    { label: 'kcal', value: fmt(p.kcal) },
    { label: 'g protein', value: fmt(p.protein) },
    { label: 'g carbs', value: fmt(p.carbs) },
    { label: 'g fat', value: fmt(p.fat) },
  ];
  const partial = read < of;

  return (
    <>
      <Card>
        <View style={styles.head}>
          <ThemedText type="smallBold" style={styles.flex} accessibilityRole="header">
            Nutrition per serving
          </ThemedText>
          <View style={[styles.pill, { borderColor: theme.secondary }]} accessibilityLabel="This is an estimate">
            <ThemedText type="small" style={{ color: theme.secondary }}>
              ≈ Estimate
            </ThemedText>
          </View>
        </View>
        <ThemedText type="small" themeColor="textSecondary">
          One of {servings} servings, worked out from the ingredients with typical values. Not a lab-tested label: brands,
          cuts and cooking change the real numbers.
        </ThemedText>

        <View style={styles.highlights}>
          {highlights.map((h) => (
            <View key={h.label} style={[styles.highlight, { backgroundColor: theme.backgroundSelected }]}>
              <ThemedText style={styles.highlightValue}>
                {'≈'}
                {h.value}
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {h.label}
              </ThemedText>
            </View>
          ))}
        </View>

        <View accessibilityLabel="Estimated nutrients per serving">
          {ROWS.map((row, i) => (
            <View key={row.key} style={[styles.row, i > 0 && { borderTopColor: theme.border, borderTopWidth: StyleSheet.hairlineWidth }]}>
              <ThemedText
                type={row.sub ? 'small' : 'smallBold'}
                themeColor={row.sub ? 'textSecondary' : undefined}
                style={[styles.flex, row.sub && styles.indent]}>
                {row.label}
              </ThemedText>
              <ThemedText type="small">
                {fmt(p[row.key])} {row.unit}
              </ThemedText>
            </View>
          ))}
        </View>

        <ThemedText type="small" themeColor={partial ? 'secondary' : 'textSecondary'}>
          {partial
            ? `Read ${read} of ${of} ingredients. Not counted: ${missing.slice(0, 4).join(', ')}${missing.length > 4 ? ` and ${missing.length - 4} more` : ''}, so the real numbers are higher.`
            : 'Every ingredient was read.'}
        </ThemedText>

        <Pressable onPress={() => setOpen((o) => !o)} accessibilityRole="button" accessibilityState={{ expanded: open }}>
          <ThemedText type="smallBold" style={{ color: theme.tint }}>
            {open ? 'Hide how it was worked out' : 'How it was worked out'}
          </ThemedText>
        </Pressable>
        {open ? (
          <View style={styles.breakdown}>
            {n.ingredients.map((ing, i) => (
              <View key={`${i}-${ing.name}`} style={styles.ingRow}>
                <ThemedText type="small" style={styles.flex}>
                  {ing.name}
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary" style={styles.ingRead}>
                  {ing.food === null
                    ? 'not in the food table'
                    : ing.grams === null
                      ? `${ing.food}, no amount`
                      : `${ing.food}, ${ing.grams < 1 ? '<1' : ing.grams} g`}
                </ThemedText>
              </View>
            ))}
            <ThemedText type="small" themeColor="textSecondary">
              Values per 100 g from the USDA National Nutrient Database (SR28, public domain), with label values for a few foods it
              doesn&apos;t list. Spoons and cups are turned into grams with each food&apos;s own weight. Worked out on this device:
              nothing is sent anywhere.
            </ThemedText>
          </View>
        ) : null}
      </Card>
      {log ? <LogMealCard {...log} perServing={p} partial={partial} /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  head: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  pill: { borderWidth: 1, borderRadius: 999, paddingHorizontal: Spacing.two, paddingVertical: 1 },
  highlights: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  highlight: { flexGrow: 1, flexBasis: 70, borderRadius: 12, padding: Spacing.two, alignItems: 'center' },
  highlightValue: { fontSize: 19, lineHeight: 24, fontWeight: '700' },
  row: { flexDirection: 'row', paddingVertical: 6, alignItems: 'center' },
  indent: { paddingLeft: Spacing.three },
  breakdown: { gap: Spacing.one },
  ingRow: { flexDirection: 'row', gap: Spacing.two },
  ingRead: { flexShrink: 1, textAlign: 'right' },
});
