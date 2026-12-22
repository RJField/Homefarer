import { fyiText, type PersonConflict } from '@homefarer/shared';
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useMe } from '@/lib/queries';

/** "!" on amber for something someone doesn't eat, a quiet "i" for what they'd rather not have. */
function Mark({ strict }: { strict: boolean }) {
  const theme = useTheme();
  return (
    <View style={[styles.mark, strict ? { backgroundColor: theme.accent, borderColor: theme.accent } : { borderColor: theme.textSecondary }]}>
      <ThemedText style={[styles.glyph, { color: strict ? theme.onAccent : theme.textSecondary }]}>{strict ? '!' : 'i'}</ThemedText>
    </View>
  );
}

/**
 * Someone's dietary needs clash with this dish, or with what was just asked for: a small icon that says so, and a
 * pop-up with who and what when it's tapped. Worth knowing, never in the way. Nothing at all when there's no clash.
 */
export function FyiIcon({ conflicts, about, style }: { conflicts: PersonConflict[]; about: 'answer' | 'dish'; style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  const me = useMe();
  const [open, setOpen] = useState(false);
  if (conflicts.length === 0) return null;
  // What someone doesn't eat comes before what they'd rather not have.
  const sorted = [...conflicts].sort((a, b) => Number(b.strict) - Number(a.strict));
  const close = () => setOpen(false);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Dietary needs: ${sorted.length} ${sorted.length === 1 ? 'thing' : 'things'} to know`}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.button, pressed && styles.pressed, style]}>
        <Mark strict={sorted[0]!.strict} />
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={close}>
        <View style={styles.center}>
          <Pressable accessibilityLabel="Close" onPress={close} style={styles.scrim} />
          <View accessibilityViewIsModal style={[styles.popup, { backgroundColor: theme.background, borderColor: theme.border }]}>
            <ThemedText style={styles.title} accessibilityRole="header">
              Good to know
            </ThemedText>
            {sorted.map((c) => (
              <View key={`${c.userId}-${c.group ?? c.label}`} style={styles.line}>
                <Mark strict={c.strict} />
                <ThemedText style={styles.flex}>{fyiText(c, me.data?.user.id, about)}</ThemedText>
              </View>
            ))}
            <Button title="Got it" onPress={close} />
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  button: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.6 },
  mark: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  glyph: { fontSize: 14, lineHeight: 18, fontWeight: 800 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.four },
  scrim: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(0,0,0,0.45)' },
  popup: { width: '100%', maxWidth: 400, borderRadius: 20, borderWidth: 1, padding: Spacing.four, gap: Spacing.three },
  title: { fontSize: 20, lineHeight: 26, fontWeight: 700 },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
});
