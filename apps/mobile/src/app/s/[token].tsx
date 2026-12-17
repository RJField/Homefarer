import { formatAmount, formatIngredient } from '@homefarer/shared';
import { useQuery } from '@tanstack/react-query';
import { Stack, useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Card, ErrorText, Loading, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { api } from '@/lib/api';
import { minutesLabel } from '@/lib/format';

/** What a share link shows: read-only, no sign-in. */
export default function SharedScreen() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const shared = useQuery({ queryKey: ['public-share', token], queryFn: () => api.openShareLink(token),
    retry: false,
    // A link can be turned off at any time, so never show a stale copy of what it pointed to.
    staleTime: 0,
    gcTime: 0,
  });

  if (shared.isPending) return <Loading />;
  if (shared.isError || !shared.data) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Homefarer' }} />
        <ErrorText error={shared.error} />
      </Screen>
    );
  }
  const s = shared.data;
  const note = (
    <ThemedText type="small" themeColor="textSecondary">
      Shared from Homefarer. Read-only{s.expiresAt ? `, until ${new Date(s.expiresAt).toLocaleDateString()}` : ''}.
    </ThemedText>
  );

  if (s.type === 'list') {
    return (
      <Screen>
        <Stack.Screen options={{ title: s.list.name }} />
        {note}
        <Card>
          {s.list.items.length === 0 ? <ThemedText themeColor="textSecondary">Nothing on this list.</ThemedText> : null}
          {s.list.items.map((i, n) => (
            <View key={n} style={styles.row}>
              <ThemedText style={[styles.flex, i.checked && styles.struck]} themeColor={i.checked ? 'textSecondary' : 'text'}>
                {i.text}
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {formatAmount(i.quantity, i.unit)}
              </ThemedText>
            </View>
          ))}
        </Card>
      </Screen>
    );
  }

  const r = s.recipe;
  const time = minutesLabel(r);
  return (
    <Screen>
      <Stack.Screen options={{ title: r.title }} />
      {note}
      <ThemedText type="subtitle">{r.title}</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        {[`Serves ${r.servings}`, time, ...r.tags].filter(Boolean).join(' · ')}
      </ThemedText>
      {r.description ? <ThemedText>{r.description}</ThemedText> : null}
      <Card>
        <ThemedText type="smallBold">Ingredients</ThemedText>
        {r.ingredients.map((i, n) => (
          <ThemedText key={n}>
            {formatIngredient(i)}
            {i.note ? <ThemedText themeColor="textSecondary">, {i.note}</ThemedText> : null}
          </ThemedText>
        ))}
      </Card>
      {r.prepSteps.length ? (
        <Card>
          <ThemedText type="smallBold">Mise en place</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Do all of this before you start cooking.
          </ThemedText>
          {r.prepSteps.map((p, n) => (
            <ThemedText key={n}>• {p}</ThemedText>
          ))}
        </Card>
      ) : null}
      {r.steps.length ? (
        <Card>
          <ThemedText type="smallBold">Cooking</ThemedText>
          {r.steps.map((p, n) => (
            <ThemedText key={n}>
              {n + 1}. {p}
            </ThemedText>
          ))}
        </Card>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingVertical: 4 },
  flex: { flex: 1 },
  struck: { textDecorationLine: 'line-through' },
});
