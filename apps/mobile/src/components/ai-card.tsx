import { RECIPE_LANGUAGES, recipeLanguageName } from '@homefarer/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { AiSettingsSheet } from '@/components/ai-settings-sheet';
import { Button, Card, Chip, ErrorText } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { settingsKeeper } from '@/lib/onboarding';
import { api, type Household, type Me } from '@/lib/api';
import { keys } from '@/lib/queries';

/**
 * Whether the household uses AI. The owner switches it; everyone else sees
 * what's set. With it off, recipe import, tag ideas, the check-in and the Home
 * add box all use the app's own rules, and nothing is sent to the AI. With it
 * on, the owner also chooses whether the Home assistant may look through the
 * family's recipes, and whether imported recipes keep their own language or
 * are translated into one the household picks.
 */
export function AiCard({ household, available, setup }: { household: Household; available: boolean; setup?: Me['aiSetup'] }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [advanced, setAdvanced] = useState(false);
  const canChange = household.role === 'owner';
  // The owner can pick Homefarer's AI and its model, or bring the household's own.
  const canBringOwn = setup?.policy !== undefined && setup.policy !== 'off';
  const advancedButton = canChange && (canBringOwn || setup?.managed) ? (
    <>
      <Button kind="secondary" title="Advanced AI settings" onPress={() => setAdvanced(true)} />
      <AiSettingsSheet householdId={household.id} visible={advanced} onClose={() => setAdvanced(false)} />
    </>
  ) : null;

  if (!available) {
    if (!canChange) return null;
    return (
      <Card>
        <ThemedText type="smallBold">AI</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {household.aiSource?.mode === 'self'
            ? "Your household's own AI can't be used right now, so the app uses its own rules. Check it in Advanced AI settings."
            : canBringOwn
              ? 'This server has no AI set up, so the app uses its own rules. You can connect your own AI account in Advanced AI settings.'
              : 'This server has no AI set up, so the app uses its own rules. Whoever runs the server can add Claude or a model of your own; the README explains how.'}
        </ThemedText>
        {advancedButton}
      </Card>
    );
  }

  async function change(save: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await save();
      await qc.invalidateQueries({ queryKey: keys.me });
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  const set = (on: boolean) => on !== household.aiEnabled && change(() => api.setHouseholdAi(household.id, on));
  const setRecipes = (on: boolean) =>
    on !== household.aiRecipes && change(() => api.setHouseholdAiRecipes(household.id, on));
  const language = household.recipeLanguage ?? null;
  const languageName = recipeLanguageName(language);
  const setLanguage = (code: string | null) =>
    code !== language && change(() => api.setHouseholdRecipeLanguage(household.id, code));

  return (
    <Card>
      <ThemedText type="smallBold">AI</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        {household.aiEnabled
          ? 'On: AI reads imported recipes, suggests tags, chats in the weekly check-in, helps on Home with the list and chores, and builds recipes with you. Only the text it needs is sent, never names. Building a recipe also sends the dietary needs at home, without saying whose.'
          : 'Off: the app uses its own rules for everything, and nothing is sent to the AI.'}
      </ThemedText>
      {canChange ? (
        <View style={styles.chips}>
          <Chip label="On" selected={household.aiEnabled} onPress={() => set(true)} />
          <Chip label="Off" selected={!household.aiEnabled} onPress={() => set(false)} />
        </View>
      ) : null}
      {household.aiEnabled ? (
        <View style={styles.sub}>
          <ThemedText type="smallBold">Recipes in the Home assistant</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {household.aiRecipes
              ? 'On: ask on Home for something to cook ("anything with chickpeas?") and it looks through the recipes you can see. Titles, tags and ingredients are sent, never who saved them.'
              : 'Off: the Home assistant only helps with the shopping list and chores, and no recipes are sent to the AI.'}
          </ThemedText>
          {canChange ? (
            <View style={styles.chips}>
              <Chip label="On" selected={household.aiRecipes} onPress={() => setRecipes(true)} />
              <Chip label="Off" selected={!household.aiRecipes} onPress={() => setRecipes(false)} />
            </View>
          ) : null}
        </View>
      ) : null}
      {household.aiEnabled ? (
        <View style={styles.sub}>
          <ThemedText type="smallBold">Language of imported recipes</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {languageName
              ? `Translate into ${languageName}: recipes imported from a link or a PDF in another language are translated into ${languageName}.`
              : 'Keep the original: imported recipes stay in the language they were written in.'}
          </ThemedText>
          {canChange ? (
            <View style={[styles.chips, styles.wrap]}>
              <Chip label="Keep the original" selected={language === null} onPress={() => setLanguage(null)} />
              {RECIPE_LANGUAGES.map((l) => (
                <Chip key={l.code} label={l.label} selected={language === l.code} onPress={() => setLanguage(l.code)} />
              ))}
            </View>
          ) : null}
        </View>
      ) : null}
      {household.aiEnabled && household.aiSource ? (
        <ThemedText type="small" themeColor="textSecondary">
          {`Uses ${household.aiSource.label}.`}
        </ThemedText>
      ) : null}
      {advancedButton}
      {canChange ? null : (
        <ThemedText type="small" themeColor="textSecondary">
          {settingsKeeper(household)} can change this.
        </ThemedText>
      )}
      <ErrorText error={error} />
    </Card>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', gap: Spacing.two },
  wrap: { flexWrap: 'wrap' },
  sub: { gap: Spacing.two, marginTop: Spacing.two },
});
