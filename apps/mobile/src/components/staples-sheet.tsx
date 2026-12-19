import type { StaplesToConfirm } from '@homefarer/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Button, ErrorText, Loading } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api } from '@/lib/api';
import { keys, useStaplesToConfirm } from '@/lib/queries';

type Answer = StaplesToConfirm['rows'][number]['answer'];

/**
 * "Staples in this recipe": the ingredients the household hasn't answered for
 * yet, each with a Staple and an Ignore box (one at most). With AI on, the
 * boxes start on the AI's picks (✦) and blank where it wasn't sure; blank rows
 * are asked again next time. With AI off, every row starts on Ignore. Without
 * a recipe, it reviews every recipe the household has, a batch at a time.
 */
export function StaplesSheet({
  recipeId,
  visible,
  onClose,
}: {
  recipeId: string | null;
  visible: boolean;
  onClose: () => void;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const sheet = useStaplesToConfirm(recipeId, visible);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable accessibilityLabel="Close" onPress={onClose} style={styles.scrim} />
      <View pointerEvents="box-none" style={styles.anchor}>
        <View
          accessibilityViewIsModal
          style={[
            styles.sheet,
            {
              backgroundColor: theme.backgroundElement,
              borderColor: theme.border,
              paddingBottom: insets.bottom + Spacing.three,
            },
          ]}>
          <ThemedText type="subtitle" style={styles.title} accessibilityRole="header">
            {recipeId ? 'Staples in this recipe' : 'Review staples'}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Staples stay off the grocery list. Ignored items are never asked about again.
          </ThemedText>
          {sheet.data ? (
            // Starts again from the server's answers whenever a new batch comes in.
            <Rows
              key={sheet.data.rows.map((r) => r.key).join('|')}
              recipeId={recipeId}
              data={sheet.data}
              onClose={onClose}
            />
          ) : sheet.error ? (
            <>
              <ErrorText error={sheet.error} />
              <Button kind="secondary" title="Close" onPress={onClose} />
            </>
          ) : (
            <Loading />
          )}
        </View>
      </View>
    </Modal>
  );
}

function Rows({ recipeId, data, onClose }: { recipeId: string | null; data: StaplesToConfirm; onClose: () => void }) {
  const theme = useTheme();
  const qc = useQueryClient();
  const [answers, setAnswers] = useState<Record<string, Answer>>(() =>
    Object.fromEntries(data.rows.map((r) => [r.key, r.answer])),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const ai = data.suggestedWith === 'ai';

  const pick = (key: string, answer: Exclude<Answer, null>) =>
    setAnswers((a) => ({ ...a, [key]: a[key] === answer ? null : answer }));

  async function save() {
    const staple = data.rows.filter((r) => answers[r.key] === 'staple').map((r) => r.name);
    const notStaple = data.rows.filter((r) => answers[r.key] === 'not_staple').map((r) => r.name);
    if (staple.length + notStaple.length === 0) return onClose();
    setBusy(true);
    setError(null);
    try {
      await api.answerStaples({ staple, notStaple });
      await Promise.all([
        qc.invalidateQueries({ queryKey: keys.ingredientCategories }),
        qc.invalidateQueries({ queryKey: keys.staplesToConfirm }),
      ]);
      // A review with more to go stays open for the next batch.
      if (recipeId || data.more === 0) onClose();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  if (data.rows.length === 0) {
    return (
      <>
        <ThemedText type="small">
          {data.canAnswer
            ? 'Nothing new to ask about.'
            : 'The adult who runs the household decides what counts as a staple.'}
        </ThemedText>
        <Button kind="secondary" title="Close" onPress={onClose} />
      </>
    );
  }

  return (
    <>
      {data.known.length > 0 ? (
        <View style={[styles.known, { backgroundColor: theme.backgroundSelected }]}>
          <ThemedText type="small">✓ Already staples: {data.known.join(', ')}</ThemedText>
        </View>
      ) : null}
      <View style={styles.header}>
        <ThemedText type="smallBold" themeColor="textSecondary" style={styles.column}>
          Staple
        </ThemedText>
        <ThemedText type="smallBold" themeColor="textSecondary" style={styles.column}>
          Ignore
        </ThemedText>
      </View>
      <ScrollView style={styles.scroll}>
        {data.rows.map((r) => (
          <View key={r.key} style={[styles.row, { borderColor: theme.border }]}>
            <ThemedText style={styles.name}>
              {r.name}
              {ai && r.answer ? <ThemedText style={{ color: theme.tint }}> ✦</ThemedText> : null}
            </ThemedText>
            <Box
              label={`${r.name} is a staple`}
              on={answers[r.key] === 'staple'}
              onPress={() => pick(r.key, 'staple')}
              fill={theme.tint}
            />
            <Box
              label={`Ignore ${r.name}`}
              on={answers[r.key] === 'not_staple'}
              onPress={() => pick(r.key, 'not_staple')}
              fill={theme.textSecondary}
            />
          </View>
        ))}
      </ScrollView>
      <ThemedText type="small" themeColor="textSecondary" style={styles.hint}>
        {ai ? '✦ suggested by AI · blank rows are asked again next time' : 'Tap Staple on the ones you keep at home'}
        {data.more > 0 ? ` · ${data.more} more after these` : ''}
      </ThemedText>
      <ErrorText error={error} />
      <Button title="Save" onPress={save} busy={busy} />
      <Button kind="secondary" title="Ask me later" onPress={onClose} />
    </>
  );
}

function Box({ label, on, onPress, fill }: { label: string; on: boolean; onPress: () => void; fill: string }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked: on }}
      onPress={onPress}
      style={[
        styles.box,
        {
          borderColor: on ? fill : theme.border,
          backgroundColor: on ? fill : 'transparent',
        },
      ]}>
      {on ? <ThemedText style={{ color: theme.onTint }}>✓</ThemedText> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  scrim: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  anchor: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  sheet: {
    width: '100%',
    maxWidth: 520,
    maxHeight: '90%',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  title: { fontSize: 22, lineHeight: 28 },
  known: {
    borderRadius: 10,
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.two + Spacing.one,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: Spacing.two,
  },
  column: { width: 64, textAlign: 'center', fontSize: 12 },
  scroll: { flexGrow: 0 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingVertical: Spacing.two,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  name: { flex: 1 },
  box: {
    width: 64,
    height: 34,
    borderRadius: 9,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hint: { textAlign: 'center' },
});
