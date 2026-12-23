import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Button, ErrorText } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api, ApiError, type Grocery, type Meal, type ShoppedFor } from '@/lib/api';
import { today } from '@/lib/dates';
import { dayInSentence, groceryLabel } from '@/lib/swaps';

type RemovableMeal = Pick<Meal, 'id' | 'title' | 'day'>;

/**
 * Taking a meal off the plan, the same way everywhere. A meal that something has already been bought for stays put and
 * asks first: render `sheet` for that. Meals before today are eaten, so those go without asking.
 */
export function useRemoveMeal({
  onRemoved,
  onSwap,
}: {
  onRemoved: (meal: RemovableMeal) => void;
  /** Offers a swap instead, where there's a way to it. */
  onSwap?: (meal: RemovableMeal) => void;
}) {
  const [asking, setAsking] = useState<{ meal: RemovableMeal; bought: Grocery[] } | null>(null);
  const m = useMutation({
    mutationFn: async ({ meal, anyway }: { meal: RemovableMeal; anyway: boolean }): Promise<Grocery[]> => {
      try {
        await api.removeMeal(meal.id, !anyway && meal.day >= today());
        return [];
      } catch (e) {
        if (e instanceof ApiError && e.status === 409) return (e.body as ShoppedFor).shoppedFor;
        throw e;
      }
    },
    onSuccess: (bought, { meal }) => {
      if (bought.length > 0) {
        setAsking({ meal, bought });
        return;
      }
      setAsking(null);
      onRemoved(meal);
    },
  });
  const close = () => {
    m.reset();
    setAsking(null);
  };

  return {
    remove: (meal: RemovableMeal) => m.mutate({ meal, anyway: false }),
    /** The meal being taken off right now. */
    removing: m.isPending ? m.variables.meal.id : null,
    error: asking ? null : m.error,
    sheet: (
      <ShoppedForSheet
        asking={asking}
        busy={m.isPending}
        error={m.error}
        onClose={close}
        onRemove={() => asking && m.mutate({ meal: asking.meal, anyway: true })}
        onSwap={
          onSwap && asking
            ? () => {
                close();
                onSwap(asking.meal);
              }
            : undefined
        }
      />
    ),
  };
}

/** "This has been shopped for": what's already bought for the meal, and what taking it off the plan means. */
function ShoppedForSheet({
  asking,
  busy,
  error,
  onClose,
  onRemove,
  onSwap,
}: {
  asking: { meal: RemovableMeal; bought: Grocery[] } | null;
  busy: boolean;
  error: unknown;
  onClose: () => void;
  onRemove: () => void;
  onSwap?: () => void;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={asking !== null} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable accessibilityLabel="Close" onPress={onClose} style={styles.scrim} />
      <View pointerEvents="box-none" style={styles.anchor}>
        {asking ? (
          <View
            accessibilityViewIsModal
            style={[styles.sheet, { backgroundColor: theme.background, borderColor: theme.border, paddingBottom: insets.bottom + Spacing.three }]}>
            <ThemedText type="subtitle" style={styles.title} accessibilityRole="header">
              This has been shopped for
            </ThemedText>
            <ThemedText>
              Already bought for {asking.meal.title}, {dayInSentence(asking.meal.day)}:
            </ThemedText>
            <ScrollView style={styles.scroll}>
              {asking.bought.map((g, i) => (
                <ThemedText key={i} type="smallBold" style={styles.item}>
                  ✓ {groceryLabel(g)}
                </ThemedText>
              ))}
            </ScrollView>
            <ThemedText type="small" themeColor="textSecondary">
              Take the meal off and there&apos;s no plan for these. Anything not bought yet comes off the list.
            </ThemedText>
            <ErrorText error={error} />
            {onSwap ? <Button title="Swap it instead" onPress={onSwap} disabled={busy} /> : null}
            <View style={styles.buttons}>
              <Button kind="secondary" title="Keep it" onPress={onClose} style={styles.flex} />
              <Button kind="danger" title="Take it off" onPress={onRemove} busy={busy} style={styles.flex} />
            </View>
          </View>
        ) : null}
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
  item: { paddingVertical: 2 },
  buttons: { flexDirection: 'row', gap: Spacing.two },
});
