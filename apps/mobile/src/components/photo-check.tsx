import { formatQuantity, type PhotoImportInfo, type RecipeDraft } from '@homefarer/shared';
import { Image } from 'expo-image';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/**
 * On the check screen after a photo import: what the AI couldn't read clearly, pages it left out, and the photos
 * themselves to compare against. The photos stay on the device only until the recipe is saved.
 */
export function PhotoCheck({ draft, photos }: { draft: RecipeDraft; photos: PhotoImportInfo & { uris?: string[] } }) {
  const theme = useTheme();
  const unclear = [
    ...photos.unclearIngredients.flatMap((n) => {
      const i = draft.ingredients[n];
      if (!i) return [];
      const amount = [i.quantity !== null ? formatQuantity(i.quantity) : null, i.unit].filter(Boolean).join(' ');
      return [amount ? `${amount} ${i.name}` : i.name];
    }),
    ...photos.unclearSteps.flatMap((n) => (draft.steps[n] !== undefined ? [`step ${n + 1}`] : [])),
  ];

  return (
    <>
      {photos.handwritten ? (
        <Card style={{ backgroundColor: theme.backgroundSelected }}>
          <ThemedText type="small">
            This looks handwritten. Handwriting isn&apos;t fully supported yet, so check every line against the photo.
          </ThemedText>
        </Card>
      ) : null}
      {unclear.length > 0 || photos.skippedPages.length > 0 ? (
        <Card style={{ backgroundColor: theme.backgroundSelected }}>
          {unclear.length > 0 ? (
            <ThemedText type="small">
              <ThemedText type="smallBold">Couldn&apos;t read clearly, check against the photo: </ThemedText>
              {unclear.join('; ')}.
            </ThemedText>
          ) : null}
          {photos.skippedPages.length > 0 ? (
            <ThemedText type="small" themeColor="textSecondary">
              {photos.skippedPages.length === 1
                ? `Page ${photos.skippedPages[0]} had nothing of the recipe on it, so it was left out.`
                : `Pages ${photos.skippedPages.join(', ')} had nothing of the recipe on them, so they were left out.`}
            </ThemedText>
          ) : null}
        </Card>
      ) : null}
      <ComparePhotos uris={photos.uris ?? []} back="Back to the recipe" />
    </>
  );
}

/** The photos a reading came from, small, each opening full screen to compare against. `back` names the way out. */
export function ComparePhotos({ uris, back }: { uris: string[]; back: string }) {
  const theme = useTheme();
  const [viewing, setViewing] = useState<number | null>(null);
  return (
    <>
      {uris.length > 0 ? (
        <Card>
          <ThemedText type="smallBold">Compare with the {uris.length === 1 ? 'photo' : 'photos'}</ThemedText>
          <View style={styles.strip}>
            {uris.map((uri, n) => (
              <Pressable
                key={uri}
                accessibilityRole="button"
                accessibilityLabel={`Open page ${n + 1}`}
                onPress={() => setViewing(n)}
                style={[styles.thumb, { borderColor: theme.border }]}>
                <Image source={{ uri }} style={styles.fill} contentFit="cover" accessibilityIgnoresInvertColors />
              </Pressable>
            ))}
          </View>
        </Card>
      ) : null}
      {viewing !== null && uris[viewing] ? (
        <Modal visible animationType="fade" onRequestClose={() => setViewing(null)}>
          <SafeAreaView style={styles.viewer}>
            {/* Pinch to zoom where the platform supports it (iPhone and the web's own zoom). */}
            <ScrollView
              style={styles.fill}
              contentContainerStyle={styles.zoom}
              maximumZoomScale={4}
              minimumZoomScale={1}
              centerContent>
              <Image source={{ uri: uris[viewing] }} style={styles.page} contentFit="contain" accessibilityLabel={`Page ${viewing + 1}`} />
            </ScrollView>
            <View style={[styles.bar, { backgroundColor: theme.background }]}>
              {uris.length > 1
                ? uris.map((uri, n) => <Chip key={uri} label={`Page ${n + 1}`} selected={n === viewing} onPress={() => setViewing(n)} />)
                : null}
              <Button title={back} onPress={() => setViewing(null)} />
            </View>
          </SafeAreaView>
        </Modal>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  strip: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  thumb: { width: 60, height: 80, borderRadius: 6, borderWidth: 1, overflow: 'hidden' },
  viewer: { flex: 1, backgroundColor: '#1c1714' },
  zoom: { flexGrow: 1, alignItems: 'center', justifyContent: 'center' },
  page: { width: '100%', height: '100%', minHeight: 400 },
  bar: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, padding: Spacing.three, justifyContent: 'center', alignItems: 'center' },
});
