import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Pressable, StyleSheet, View } from 'react-native';

import { AvatarView } from '@/components/avatar';
import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api, type Household } from '@/lib/api';
import { today } from '@/lib/dates';
import { keys, useDietNuggets } from '@/lib/queries';

/**
 * "Food for thought" on Home: three short notes about the next 7 days of
 * meals, read out by the family's pet (or a Bean dog when there's none). With
 * AI on they're written by the AI and cached on the server per plan; without
 * it they're simple facts. Hidden when it can't be loaded.
 */
export function DietNuggetsCard({ household, wide }: { household?: Household; wide: boolean }) {
  const theme = useTheme();
  const qc = useQueryClient();
  const from = today();
  const nuggets = useDietNuggets(from);
  const refresh = useMutation({
    mutationFn: () => api.dietNuggets(from, true),
    onSuccess: (data) => qc.setQueryData(keys.nuggets(from), data),
  });
  const pet = household?.pets[0];
  const data = nuggets.data;
  if (!data && !nuggets.isPending) return null;

  const busy = nuggets.isPending || refresh.isPending;
  const empty = data && !data.nuggets.length;
  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <View style={[styles.mascot, { backgroundColor: `${theme.accent}55` }]}>
          <AvatarView avatar={pet?.avatar} fallbackKind="dog" seed={pet?.id ?? 'homefarer-nuggets'} size={56} mood={busy ? 'sleepy' : 'joy'} />
        </View>
        <View style={styles.flex}>
          <ThemedText style={styles.title} accessibilityRole="header">
            Food for thought
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {busy
              ? 'Sniffing through the menu…'
              : `${pet ? `${pet.name.split(' ')[0]} sniffed` : 'Sniffed'} through the next 7 days`}
          </ThemedText>
        </View>
        {data?.nuggets.length ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Show new notes"
            onPress={() => refresh.mutate()}
            disabled={busy}
            hitSlop={8}
            style={[styles.refresh, { borderColor: theme.border, opacity: busy ? 0.5 : 1 }]}>
            <ThemedText type="smallBold" themeColor="tint">
              ↻ New
            </ThemedText>
          </Pressable>
        ) : null}
      </View>

      {empty ? (
        <ThemedText type="small" themeColor="textSecondary">
          Nothing planned for the next 7 days yet. Plan a few meals and there&apos;ll be something to sniff out.
        </ThemedText>
      ) : (
        <View style={[styles.nuggets, wide && styles.nuggetsWide]} accessibilityLiveRegion="polite">
          {(data?.nuggets ?? PLACEHOLDER).map((n, i) => (
            <View
              key={`${i}-${n.text}`}
              style={[styles.nugget, wide && styles.nuggetWide, { backgroundColor: theme.backgroundSelected, opacity: data ? 1 : 0.5 }]}>
              <View style={[styles.emoji, { backgroundColor: theme.backgroundElement }]}>
                <ThemedText style={styles.emojiText} importantForAccessibility="no">
                  {n.emoji}
                </ThemedText>
              </View>
              <ThemedText type="small" style={styles.flex}>
                {n.text}
              </ThemedText>
            </View>
          ))}
        </View>
      )}

      {data?.nuggets.length ? (
        <ThemedText type="small" themeColor="textSecondary" style={styles.footnote}>
          {data.source === 'ai'
            ? 'Written by AI from your planned meals and recipes. Just for fun, not health advice.'
            : 'Simple facts from your planned meals and recipes.'}
        </ThemedText>
      ) : null}
      {refresh.error ? (
        <ThemedText type="small" themeColor="textSecondary">
          Couldn&apos;t get new notes. Try again in a moment.
        </ThemedText>
      ) : null}
    </Card>
  );
}

const PLACEHOLDER = [
  { emoji: '🥕', text: ' ' },
  { emoji: '🫘', text: '  ' },
  { emoji: '🍝', text: '   ' },
];

const styles = StyleSheet.create({
  card: { gap: Spacing.three },
  flex: { flex: 1, minWidth: 0 },
  head: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  mascot: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'flex-end', overflow: 'hidden' },
  title: { fontSize: 18, lineHeight: 24, fontWeight: 700 },
  refresh: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, minHeight: 32, justifyContent: 'center' },
  nuggets: { gap: Spacing.two },
  nuggetsWide: { flexDirection: 'row' },
  nugget: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, borderRadius: 14, padding: Spacing.two, paddingRight: Spacing.three, minHeight: 52 },
  nuggetWide: { flex: 1, alignItems: 'flex-start' },
  emoji: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  emojiText: { fontSize: 20, lineHeight: 24 },
  footnote: { fontSize: 12, lineHeight: 16 },
});
