import { nameIdeas, type RenamedIngredient } from '@homefarer/shared';
import { useQuery } from '@tanstack/react-query';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api } from '@/lib/api';
import { keys } from '@/lib/queries';
import { renameLine, textToIngredients } from '@/lib/recipe-text';

/**
 * On the check screen after an AI import: each ingredient that got the household's own name instead of the
 * recipe's, with a way back. A rename whose line was edited or removed since is no longer listed.
 */
export function RenamedNames({ renamed, names, onSwap }: {
  renamed: readonly RenamedIngredient[];
  /** The names in the ingredient list now. */
  names: readonly string[];
  onSwap: (was: string, now: string) => void;
}) {
  const theme = useTheme();
  const shown = renamed.filter((r) => names.includes(r.to) || names.includes(r.from));
  if (shown.length === 0) return null;
  return (
    <Card style={{ backgroundColor: theme.backgroundSelected }}>
      <ThemedText type="smallBold">Named the way you name them</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        So they add up on your grocery list. If one isn&apos;t the same thing, change it back.
      </ThemedText>
      {shown.map((r) => {
        const kept = !names.includes(r.to);
        return (
          <View key={`${r.from}|${r.to}`} style={styles.row}>
            <ThemedText type="small" style={styles.flex}>
              {kept ? `Kept "${r.from}" from the recipe` : `"${r.from}" in the recipe is now "${r.to}"`}
            </ThemedText>
            <Button
              kind="secondary"
              title={kept ? `Use ${r.to}` : `Keep ${r.from}`}
              onPress={() => (kept ? onSwap(r.from, r.to) : onSwap(r.to, r.from))}
            />
          </View>
        );
      })}
    </Card>
  );
}

/** Names the household already uses, for the ingredient line being typed. Tapping one completes the line. */
export function NameIdeas({ text, line, onPick }: { text: string; line: number; onPick: (text: string) => void }) {
  const known = useQuery({ queryKey: [...keys.recipes, 'ingredient-names'], queryFn: api.ingredientNames, staleTime: 5 * 60_000 });
  const [typed] = line >= 0 ? textToIngredients(text.split('\n')[line] ?? '') : [];
  const ideas = typed ? nameIdeas(known.data ?? [], typed.name) : [];
  if (!typed || ideas.length === 0) return null;
  const pick = (name: string) =>
    onPick(text.split('\n').map((l, n) => (n === line ? renameLine(l, typed.name, name) : l)).join('\n'));
  return (
    <View style={styles.ideas}>
      <ThemedText type="small" themeColor="textSecondary">Names you already use, tap to fill in</ThemedText>
      <View style={styles.chips}>
        {ideas.map((name) => (
          <Chip key={name} label={name} accessibilityLabel={`Use the name ${name}`} role="button" selected={false} onPress={() => pick(name)} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.two },
  flex: { flexGrow: 1, flexShrink: 1, flexBasis: 180 },
  ideas: { gap: Spacing.two },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
});
