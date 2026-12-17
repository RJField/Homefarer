import {
  DIET_GROUP_KIND_LABEL, DIET_GROUPS, ingredientKey, NO_DIETARY_NEEDS, type DietaryNeeds, type DietGroupKind,
} from '@homefarer/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, ErrorText, Loading, Screen, TextField } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api } from '@/lib/api';
import { keys, useIsOnline, useMe } from '@/lib/queries';
import { RequireSession } from '@/lib/session';

export default function DietaryScreen() {
  return (
    <RequireSession>
      <DietaryEditor />
    </RequireSession>
  );
}

function DietaryEditor() {
  const me = useMe();
  if (me.isPending) return <Loading />;
  if (!me.data) return <Screen><ErrorText error={me.error ?? 'Not signed in'} /></Screen>;
  return <Editor initial={me.data.user.dietary ?? NO_DIETARY_NEEDS} />;
}

const KINDS: DietGroupKind[] = ['diet', 'allergy', 'faith'];

function Editor({ initial }: { initial: DietaryNeeds }) {
  const qc = useQueryClient();
  const online = useIsOnline();
  const [needs, setNeeds] = useState<DietaryNeeds>(initial);
  const [ingredient, setIngredient] = useState('');
  const save = useMutation({
    mutationFn: () => api.setMyDietary(needs),
    onSuccess: async () => {
      await Promise.all([qc.invalidateQueries({ queryKey: keys.me }), qc.invalidateQueries({ queryKey: keys.plan }), qc.invalidateQueries({ queryKey: keys.recipes })]);
      router.back();
    },
  });

  const picked = (key: string) => needs.groups.find((g) => g.key === key);
  const toggleGroup = (key: string) =>
    setNeeds({
      ...needs,
      groups: picked(key) ? needs.groups.filter((g) => g.key !== key) : [...needs.groups, { key, strict: true }],
    });
  const setGroupStrict = (key: string, strict: boolean) =>
    setNeeds({ ...needs, groups: needs.groups.map((g) => (g.key === key ? { ...g, strict } : g)) });

  function addIngredient() {
    const name = ingredient.trim();
    if (!name) return;
    if (!needs.ingredients.some((i) => ingredientKey(i.name) === ingredientKey(name))) {
      setNeeds({ ...needs, ingredients: [...needs.ingredients, { name, strict: false }] });
    }
    setIngredient('');
  }
  const setIngredientStrict = (name: string, strict: boolean) =>
    setNeeds({ ...needs, ingredients: needs.ingredients.map((i) => (i.name === name ? { ...i, strict } : i)) });
  const removeIngredient = (name: string) => setNeeds({ ...needs, ingredients: needs.ingredients.filter((i) => i.name !== name) });

  return (
    <Screen>
      <ThemedText type="small" themeColor="textSecondary">
        Your household sees these, so the meal plan can warn when a meal has something you can&apos;t or would rather not eat. Only
        you can change them. The check reads ingredient names, so it&apos;s a reminder to look, not a guarantee.
      </ThemedText>

      {KINDS.map((kind) => (
        <Card key={kind}>
          <ThemedText type="smallBold">{DIET_GROUP_KIND_LABEL[kind]}</ThemedText>
          <View style={styles.chips}>
            {DIET_GROUPS.filter((g) => g.kind === kind).map((g) => (
              <Chip
                key={g.key}
                role="button"
                label={g.label}
                selected={Boolean(picked(g.key))}
                accessibilityLabel={`${g.label}, ${picked(g.key) ? 'picked' : 'not picked'}`}
                onPress={() => toggleGroup(g.key)}
              />
            ))}
          </View>
          {needs.groups
            .filter((p) => DIET_GROUPS.find((g) => g.key === p.key)?.kind === kind)
            .map((p) => (
              <NeedRow
                key={p.key}
                label={DIET_GROUPS.find((g) => g.key === p.key)!.label}
                strict={p.strict}
                onStrict={(s) => setGroupStrict(p.key, s)}
                onRemove={() => toggleGroup(p.key)}
              />
            ))}
        </Card>
      ))}

      <Card>
        <ThemedText type="smallBold">Ingredients you avoid</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          Anything else, such as mushrooms, coriander or kiwi.
        </ThemedText>
        <View style={styles.addRow}>
          <View style={styles.flex}>
            <TextField placeholder="e.g. mushrooms" value={ingredient} onChangeText={setIngredient} onSubmitEditing={addIngredient} />
          </View>
          <Button kind="secondary" title="Add" onPress={addIngredient} disabled={!ingredient.trim()} />
        </View>
        {needs.ingredients.map((i) => (
          <NeedRow
            key={i.name}
            label={i.name}
            strict={i.strict}
            onStrict={(s) => setIngredientStrict(i.name, s)}
            onRemove={() => removeIngredient(i.name)}
          />
        ))}
      </Card>

      <ErrorText error={save.error} />
      <Button title="Save" onPress={() => save.mutate()} busy={save.isPending} disabled={!online} />
    </Screen>
  );
}

/** One picked need: a must or a preference, and a way to take it off. */
function NeedRow({
  label, strict, onStrict, onRemove,
}: { label: string; strict: boolean; onStrict: (strict: boolean) => void; onRemove: () => void }) {
  const theme = useTheme();
  return (
    <View style={[styles.needRow, { borderTopColor: theme.border }]}>
      <ThemedText style={styles.flex}>{label}</ThemedText>
      <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel={`How strict for ${label}`}>
        <Chip label="Must avoid" selected={strict} onPress={() => onStrict(true)} />
        <Chip label="Prefer not" selected={!strict} onPress={() => onStrict(false)} />
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${label}`} onPress={onRemove} hitSlop={8}>
        <ThemedText themeColor="textSecondary">✕</ThemedText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  addRow: { flexDirection: 'row', gap: Spacing.two, alignItems: 'center' },
  needRow: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingTop: Spacing.two, borderTopWidth: StyleSheet.hairlineWidth,
    flexWrap: 'wrap',
  },
});
