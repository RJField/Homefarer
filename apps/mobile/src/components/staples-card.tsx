import { baseStaples, categoryKey } from '@homefarer/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { StaplesSheet } from '@/components/staples-sheet';
import { Button, Card, Chip, CollapsibleSection, ErrorText, TextField } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { api } from '@/lib/api';
import { keys, useIngredientCategories, useIsOnline, useStaplesLeftToReview } from '@/lib/queries';

/**
 * The household's staples: things it always keeps at home. Planned meals
 * leave them off the grocery list, and the weekly check-in asks whether the
 * ones that week's recipes use are stocked. The owner changes them; everyone
 * else sees them. Ingredients the owner said aren't staples are listed under
 * Ignored, where they can be taken off so recipes ask about them again.
 */
export function StaplesCard({ canChange, keeper, language }: { canChange: boolean; keeper: string; language: string | null }) {
  const categories = useIngredientCategories();
  const online = useIsOnline();
  const qc = useQueryClient();
  const [text, setText] = useState('');
  const [error, setError] = useState<unknown>(null);
  const staples = (categories.data ?? []).filter((c) => c.category === 'staple');
  const ignored = (categories.data ?? []).filter((c) => c.category === 'not_staple');
  const answered = new Set((categories.data ?? []).map((s) => s.key));
  const ideas = baseStaples(language).filter((name) => !answered.has(categoryKey(name))).slice(0, 8);
  const left = useStaplesLeftToReview(canChange);
  const [reviewing, setReviewing] = useState(false);

  async function change(run: () => Promise<unknown>) {
    setError(null);
    try {
      await run();
    } catch (e) {
      setError(e);
    }
    await Promise.all([
      qc.invalidateQueries({ queryKey: keys.ingredientCategories }),
      qc.invalidateQueries({ queryKey: keys.staplesToConfirm }),
    ]);
  }

  const add = () => {
    const names = text.split(/[,\n]+/).map((w) => w.trim()).filter(Boolean);
    if (names.length === 0) return;
    setText('');
    change(() => api.addStaples(names));
  };

  return (
    <>
      {canChange && left.data ? (
        <Card>
          <ThemedText type="smallBold">Review staples</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {left.data === 1 ? "1 ingredient in your recipes hasn't" : `${left.data} ingredients in your recipes haven't`} been
            sorted yet. Say which you keep at home, and ignore the rest.
          </ThemedText>
          <Button kind="secondary" title="Review" onPress={() => setReviewing(true)} />
          <StaplesSheet recipeId={null} visible={reviewing} onClose={() => setReviewing(false)} />
        </Card>
      ) : null}
      <Card>
        <ThemedText type="smallBold">Staples</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          Things you always keep at home. Planned meals leave them off the grocery list, and the weekly check-in asks
          whether the ones that week&apos;s recipes use are stocked.
        </ThemedText>
        {/* Never a blank card: say when they're still on their way or couldn't be fetched. */}
        {categories.isPending && categories.fetchStatus !== 'paused' ? (
          <ThemedText type="small" themeColor="textSecondary" accessibilityLiveRegion="polite">
            Getting your staples…
          </ThemedText>
        ) : null}
        {categories.isError || (categories.isPending && categories.fetchStatus === 'paused') ? (
          <View style={styles.problem}>
            <ThemedText type="small" themeColor="danger" style={styles.field}>
              {categories.isError ? "Couldn't get your staples." : "You're offline, so your staples can't load yet."}
            </ThemedText>
            <Button title="Try again" kind="secondary" onPress={() => categories.refetch()} busy={categories.isFetching} />
          </View>
        ) : null}
        {staples.length > 0 && !canChange ? (
          <View style={styles.chips}>
            {staples.map((s) => (
              <Chip key={s.key} role="text" selected label={s.name} />
            ))}
          </View>
        ) : null}
        {staples.length > 0 && canChange ? (
          <View style={styles.chips}>
            {staples.map((s) => (
              <Chip
                key={s.key}
                role="button"
                selected
                label={`${s.name} ✕`}
                accessibilityLabel={`Remove ${s.name} from staples`}
                onPress={() => change(() => api.removeIngredientCategory(s.key))}
              />
            ))}
          </View>
        ) : null}
        {!canChange && categories.isSuccess ? (
          <ThemedText type="small" themeColor="textSecondary">
            {staples.length ? '' : 'None yet. '}{keeper} can change these.
          </ThemedText>
        ) : null}
        {canChange && ideas.length > 0 && categories.isSuccess ? (
          <>
            <ThemedText type="small" themeColor="textSecondary">
              {staples.length ? 'More ideas:' : 'Tap to add:'}
            </ThemedText>
            <View style={styles.chips}>
              {ideas.map((name) => (
                <Chip
                  key={name}
                  role="button"
                  selected={false}
                  label={`+ ${name}`}
                  accessibilityLabel={`Add ${name} to staples`}
                  onPress={() => change(() => api.addStaples([name]))}
                />
              ))}
            </View>
          </>
        ) : null}
        {canChange ? (
          <View style={styles.row}>
            <View style={styles.field}>
              <TextField
                placeholder="e.g. cumin, rice vinegar"
                value={text}
                onChangeText={setText}
                onSubmitEditing={add}
              />
            </View>
            <Button title="Add" kind="secondary" onPress={add} disabled={!text.trim() || !online} />
          </View>
        ) : null}
        <ErrorText error={error} />
      </Card>
      {ignored.length > 0 ? (
        <CollapsibleSection title="Ignored" summary={`${ignored.length}`}>
          <Card>
            <ThemedText type="small" themeColor="textSecondary">
              Not staples, so recipes don&apos;t ask about them.{canChange ? ' Tap one to be asked again.' : ''}
            </ThemedText>
            <View style={styles.chips}>
              {ignored.map((s) =>
                canChange ? (
                  <Chip
                    key={s.key}
                    role="button"
                    selected={false}
                    label={`${s.name} ✕`}
                    accessibilityLabel={`Ask about ${s.name} again`}
                    onPress={() => change(() => api.removeIngredientCategory(s.key))}
                  />
                ) : (
                  <Chip key={s.key} role="text" selected={false} label={s.name} />
                ),
              )}
            </View>
          </Card>
        </CollapsibleSection>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  row: { flexDirection: 'row', gap: Spacing.two, alignItems: 'flex-end' },
  field: { flex: 1 },
  problem: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
});
