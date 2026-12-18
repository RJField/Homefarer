import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Card, Chip, ErrorText } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { settingsKeeper } from '@/lib/onboarding';
import { api, type Household } from '@/lib/api';
import { keys } from '@/lib/queries';

/**
 * Whether the household uses AI. The owner switches it; everyone else sees
 * what's set. With it off, recipe import, tag ideas, the check-in and the Home
 * add box all use the app's own rules, and nothing is sent to the AI. With it
 * on, the owner also chooses whether the Home assistant may look through the
 * family's recipes.
 */
export function AiCard({ household, available }: { household: Household; available: boolean }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const canChange = household.role === 'owner';

  if (!available) {
    if (!canChange) return null;
    return (
      <Card>
        <ThemedText type="smallBold">AI</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          This server has no AI set up, so the app uses its own rules. Whoever runs the server can add Claude or a
          model of your own; the README explains how.
        </ThemedText>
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

  return (
    <Card>
      <ThemedText type="smallBold">AI</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        {household.aiEnabled
          ? 'On: AI reads imported recipes, suggests tags, chats in the weekly check-in and helps on Home. Only the text it needs is sent, never names.'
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
              : 'Off: the Home assistant only helps with the shopping list, and no recipes are sent to the AI.'}
          </ThemedText>
          {canChange ? (
            <View style={styles.chips}>
              <Chip label="On" selected={household.aiRecipes} onPress={() => setRecipes(true)} />
              <Chip label="Off" selected={!household.aiRecipes} onPress={() => setRecipes(false)} />
            </View>
          ) : null}
        </View>
      ) : null}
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
  sub: { gap: Spacing.two, marginTop: Spacing.two },
});
