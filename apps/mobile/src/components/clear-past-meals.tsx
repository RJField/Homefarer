import { formatAmount } from '@homefarer/shared';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Button, ErrorText } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { PastMeal } from '@/lib/api';
import { shortDay, SLOT_LABEL } from '@/lib/dates';
import { useClearPastMeals, useIsOnline, usePastMeals } from '@/lib/queries';

/**
 * "Clear past meals": takes the groceries for meals planned before today back off the list, after showing what
 * would go, meal by meal. Shows nothing while there's nothing to clear. With `listId`, only that list; without,
 * every list this person can change (the plan's button).
 */
export function ClearPastMeals({ listId }: { listId?: string }) {
  const past = usePastMeals(listId);
  const online = useIsOnline();
  const [open, setOpen] = useState(false);
  const meals = past.data ?? [];
  if (meals.length === 0) return null;
  return (
    <>
      <Button
        kind="secondary"
        title={`Clear past meals (${meals.length})`}
        disabled={!online}
        onPress={() => setOpen(true)}
      />
      <ClearSheet meals={meals} listId={listId} visible={open} onClose={() => setOpen(false)} />
    </>
  );
}

function ClearSheet({ meals, listId, visible, onClose }: { meals: PastMeal[]; listId?: string; visible: boolean; onClose: () => void }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const clear = useClearPastMeals(listId);
  const lines = new Set(meals.flatMap((m) => m.items.filter((i) => i.goes).map((i) => i.itemId))).size;
  const lowered = new Set(meals.flatMap((m) => m.items.filter((i) => !i.goes).map((i) => i.itemId))).size;
  const manyLists = new Set(meals.map((m) => m.listId)).size > 1;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable accessibilityLabel="Close" onPress={onClose} style={styles.scrim} />
      <View pointerEvents="box-none" style={styles.anchor}>
        <View
          accessibilityViewIsModal
          style={[styles.sheet, { backgroundColor: theme.background, borderColor: theme.border, paddingBottom: insets.bottom + Spacing.three }]}>
          <ThemedText type="subtitle" style={styles.title} accessibilityRole="header">
            Clear past meals?
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            These meals were planned before today, so their groceries come off the list. Anything already ticked off,
            or typed in by hand, stays.
          </ThemedText>
          <ScrollView style={styles.scroll} contentContainerStyle={styles.meals}>
            {meals.map((m) => (
              <View key={`${m.mealId}:${m.listId}`} style={styles.meal}>
                <ThemedText type="smallBold">
                  {m.title}
                  <ThemedText type="small" themeColor="textSecondary">
                    {`  ${shortDay(m.day)} · ${SLOT_LABEL[m.slot]}${manyLists ? ` · ${m.listName}` : ''}`}
                  </ThemedText>
                </ThemedText>
                {m.items.map((i) => {
                  const amount = formatAmount(i.quantity, i.unit);
                  return (
                    <ThemedText key={i.itemId} type="small" themeColor={i.goes ? 'text' : 'textSecondary'}>
                      {`${i.text}${amount ? ` ${amount}` : ''}${i.goes ? '' : ' (less of it; the rest stays for other meals)'}`}
                    </ThemedText>
                  );
                })}
              </View>
            ))}
          </ScrollView>
          <ErrorText error={clear.error} />
          <View style={styles.buttons}>
            <Button kind="secondary" title="Keep them" onPress={onClose} style={styles.flex} />
            <Button
              kind="danger"
              title={lines > 0 ? `Remove ${lines} ${lines === 1 ? 'item' : 'items'}` : `Lower ${lowered} ${lowered === 1 ? 'item' : 'items'}`}
              busy={clear.isPending}
              style={styles.flex}
              onPress={() => clear.mutate(undefined, { onSuccess: onClose })}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scrim: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(0,0,0,0.45)' },
  anchor: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  sheet: {
    width: '100%',
    maxWidth: 520,
    maxHeight: '85%',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    padding: Spacing.three,
    gap: Spacing.three,
  },
  title: { fontSize: 22, lineHeight: 28 },
  scroll: { flexGrow: 0 },
  meals: { gap: Spacing.three },
  meal: { gap: Spacing.half },
  buttons: { flexDirection: 'row', gap: Spacing.two },
});
