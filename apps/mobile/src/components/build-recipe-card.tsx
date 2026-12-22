import { router } from 'expo-router';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { GuessScene } from '@/components/guess-scene';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** The way into "Let's build a recipe", at the top of Add a recipe. Beside its text on wide screens, so it stays low. */
export function BuildRecipeCard() {
  const theme = useTheme();
  const wide = useWindowDimensions().width >= 600;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Let's build a recipe. Answer a few questions to work out what you're craving"
      onPress={() => router.push('/recipes/build')}
      style={({ pressed }) => [styles.card, wide && styles.wide, { backgroundColor: theme.backgroundElement, borderColor: theme.border, opacity: pressed ? 0.85 : 1 }]}>
      <View style={wide ? styles.sceneWide : null}>
        <GuessScene stage="puzzled" style={styles.scene} />
      </View>
      <View style={[styles.text, wide && styles.textWide]}>
        <ThemedText style={[styles.title, { color: theme.tint }]}>Let&apos;s build a recipe</ThemedText>
        <ThemedText type="small">Not sure what to cook? Answer a few questions and we&apos;ll work out what you&apos;re craving.</ThemedText>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 18, borderWidth: 1, overflow: 'hidden' },
  wide: { flexDirection: 'row', alignItems: 'center' },
  scene: { borderWidth: 0, borderRadius: 0 },
  sceneWide: { width: '52%' },
  text: { paddingHorizontal: Spacing.three, paddingVertical: 12, gap: 2 },
  textWide: { flex: 1 },
  title: { fontSize: 18, lineHeight: 24, fontWeight: 700 },
});
