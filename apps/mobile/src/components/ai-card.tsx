import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Card, Chip, ErrorText } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { api, type Household } from '@/lib/api';
import { keys } from '@/lib/queries';

/**
 * Whether the household uses AI. The owner switches it; everyone else sees what's set. With
 * it off, recipe import, tag ideas, the check-in and the Home add box all use
 * the app's own rules, and nothing is sent to the AI.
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

  async function set(on: boolean) {
    if (on === household.aiEnabled || busy) return;
    setBusy(true);
    setError(null);
    try {
      await api.setHouseholdAi(household.id, on);
      await qc.invalidateQueries({ queryKey: keys.me });
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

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
      ) : (
        <ThemedText type="small" themeColor="textSecondary">
          The household owner can change this.
        </ThemedText>
      )}
      <ErrorText error={error} />
    </Card>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', gap: Spacing.two },
});
