import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, ErrorText, TextField } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { api } from '@/lib/api';
import { keys, useHouseholdWords } from '@/lib/queries';

/**
 * The household's own words, which the spelling check on lists accepts as
 * they are. Words also land here when anyone taps "Keep" on a suggestion.
 * Only the owner adds or removes them here; everyone else sees them.
 */
export function WordsCard({ canChange, keeper }: { canChange: boolean; keeper: string }) {
  const words = useHouseholdWords();
  const qc = useQueryClient();
  const [text, setText] = useState('');
  const [error, setError] = useState<unknown>(null);

  async function change(run: () => Promise<void>) {
    setError(null);
    try {
      await run();
    } catch (e) {
      setError(e);
    }
    await qc.invalidateQueries({ queryKey: keys.words });
  }

  const add = () => {
    const list = text.toLowerCase().split(/[,\n]+/).map((w) => w.trim()).filter((w) => w.length >= 2);
    if (list.length === 0) return;
    setText('');
    change(() => api.addWords(list));
  };

  return (
    <Card>
      <ThemedText type="smallBold">Our words</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        The spelling check on lists knows thousands of everyday items. Add your family&apos;s own words here so it
        doesn&apos;t question them.
      </ThemedText>
      {words.data && words.data.length > 0 ? (
        <View style={styles.chips}>
          {words.data.map((w) =>
            canChange ? (
              <Chip
                key={w}
                role="button"
                selected={false}
                label={`${w} ✕`}
                accessibilityLabel={`Remove ${w}`}
                onPress={() => change(() => api.removeWord(w))}
              />
            ) : (
              <Chip key={w} role="text" selected={false} label={w} />
            ),
          )}
        </View>
      ) : null}
      {canChange ? (
        <View style={styles.row}>
          <View style={styles.field}>
            <TextField placeholder="e.g. pomelo, kombucha" value={text} onChangeText={setText} onSubmitEditing={add} />
          </View>
          <Button title="Add" kind="secondary" onPress={add} disabled={!text.trim()} />
        </View>
      ) : (
        <ThemedText type="small" themeColor="textSecondary">
          When the spelling check questions a word on a list, tap Keep and it lands here. {keeper} can remove
          words.
        </ThemedText>
      )}
      <ErrorText error={error} />
    </Card>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  row: { flexDirection: 'row', gap: Spacing.two, alignItems: 'flex-end' },
  field: { flex: 1 },
});
