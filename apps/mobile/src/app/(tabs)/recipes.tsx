import { matchReasonLabel, searchRecipes } from '@homefarer/shared';
import { Link } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { RecipeCardStencil } from '@/components/recipe-card-stencil';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Loading, Screen, TextField } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { RecipeSummary } from '@/lib/api';
import { downloadCookbook } from '@/lib/cookbook';
import { minutesLabel } from '@/lib/format';
import { useMe, useRecipes } from '@/lib/queries';
import { RequireSession } from '@/lib/session';

export default function RecipesScreen() {
  return (
    <RequireSession>
      <Recipes />
    </RequireSession>
  );
}

function Recipes() {
  const recipes = useRecipes();
  const me = useMe();
  const [query, setQuery] = useState('');
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<unknown>(null);

  const shown = useMemo(() => searchRecipes(recipes.data ?? [], query), [recipes.data, query]);
  const searching = query.trim().length > 0;

  async function exportCookbook(ids?: string[]) {
    setExporting(true);
    setExportError(null);
    try {
      await downloadCookbook(ids);
      setSelecting(false);
      setPicked([]);
    } catch (e) {
      setExportError(e);
    } finally {
      setExporting(false);
    }
  }

  return (
    <Screen>
      <View style={styles.actions}>
        <Link href="/recipes/import" asChild>
          <Button title="Add a recipe" onPress={() => {}} style={styles.flex} />
        </Link>
        {recipes.data?.length ? (
          <Button
            kind="secondary"
            title={selecting ? 'Cancel' : 'Export cookbook'}
            onPress={() => {
              setSelecting(!selecting);
              setPicked([]);
            }}
            style={styles.flex}
          />
        ) : null}
      </View>

      {selecting ? (
        <Card>
          <ThemedText type="small">
            Download a zip with one printable PDF per recipe. Tap recipes to pick some, or export them all.
          </ThemedText>
          <View style={styles.actions}>
            <Button
              title={`Export all (${recipes.data?.length ?? 0})`}
              kind="secondary"
              onPress={() => exportCookbook()}
              busy={exporting && picked.length === 0}
              style={styles.flex}
            />
            <Button
              title={`Export picked (${picked.length})`}
              onPress={() => exportCookbook(picked)}
              disabled={picked.length === 0}
              busy={exporting && picked.length > 0}
              style={styles.flex}
            />
          </View>
          <ErrorText error={exportError} />
        </Card>
      ) : null}

      {recipes.data?.length ? (
        <TextField placeholder="Search by name, ingredient or tag" value={query} onChangeText={setQuery} />
      ) : null}

      {recipes.isPending ? <Loading /> : null}
      {recipes.data ? null : <ErrorText error={recipes.error} />}
      {recipes.data?.length === 0 ? (
        <Card>
          <ThemedText type="smallBold">No recipes yet</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Paste a link to a recipe you like and Homefarer turns it into a tidy recipe card, with the prep laid out
            before the cooking.
          </ThemedText>
        </Card>
      ) : null}

      {searching && recipes.data?.length && shown.length === 0 ? (
        <Card>
          <ThemedText type="smallBold">Nothing matches “{query.trim()}”</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Search looks through recipe names, ingredients, tags and descriptions. Try a single ingredient, like
            “garlic”, or check the spelling.
          </ThemedText>
          <Button kind="secondary" title="Clear search" onPress={() => setQuery('')} />
        </Card>
      ) : null}

      {shown.map(({ recipe: r, reasons }) =>
        selecting ? (
          <Pressable
            key={r.id}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: picked.includes(r.id) }}
            onPress={() => setPicked(picked.includes(r.id) ? picked.filter((p) => p !== r.id) : [...picked, r.id])}>
            <RecipeRow
              recipe={r}
              picked={picked.includes(r.id)}
              mine={r.ownerId === me.data?.user.id}
              why={matchReasonLabel(reasons)}
            />
          </Pressable>
        ) : (
          <Link key={r.id} href={{ pathname: '/recipes/[id]', params: { id: r.id } }} asChild>
            <Pressable>
              <RecipeRow recipe={r} mine={r.ownerId === me.data?.user.id} why={matchReasonLabel(reasons)} />
            </Pressable>
          </Link>
        ),
      )}
    </Screen>
  );
}

function RecipeRow({
  recipe,
  picked,
  mine,
  why,
}: {
  recipe: RecipeSummary;
  picked?: boolean;
  mine: boolean;
  /** Why it turned up in a search, such as "contains olive oil". */
  why?: string | null;
}) {
  const theme = useTheme();
  const time = minutesLabel(recipe);
  const facts = [time, `serves ${recipe.servings}`, mine ? null : 'shared with you'].filter(Boolean).join(' · ');
  return (
    <Card style={[styles.row, picked ? { borderColor: theme.tint, borderWidth: 2 } : null]}>
      <RecipeCardStencil recipeId={recipe.id} ingredients={recipe.ingredients} />
      {picked !== undefined ? (
        <View style={[styles.check, { borderColor: picked ? theme.tint : theme.textSecondary }, picked && { backgroundColor: theme.tint }]}>
          {picked ? <ThemedText style={{ color: theme.onTint, fontWeight: 700 }}>✓</ThemedText> : null}
        </View>
      ) : null}
      <View style={styles.flex}>
        <ThemedText type="smallBold">{recipe.title}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {facts}
        </ThemedText>
        {why ? (
          <ThemedText type="small" themeColor="tint" numberOfLines={2}>
            {why}
          </ThemedText>
        ) : null}
        {recipe.tags.length ? (
          <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
            {recipe.tags.slice(0, 4).join(', ')}
          </ThemedText>
        ) : null}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  actions: { flexDirection: 'row', gap: Spacing.two },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, overflow: 'hidden' },
  check: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
});
