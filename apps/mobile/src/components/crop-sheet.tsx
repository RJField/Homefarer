import { Image } from 'expo-image';
import { useMemo, useState } from 'react';
import { Modal, PanResponder, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { CropRect, Page } from '@/lib/recipe-photos';

type Box = { left: number; top: number; right: number; bottom: number };
type Corner = 'tl' | 'tr' | 'bl' | 'br';

const HANDLE = 28;
/** The smallest crop, in points on screen, so a slip can't make it vanish. */
const MIN = 48;

/**
 * Full-screen crop for one page: drag the corners to just the recipe, leaving out a photo or the next recipe on the
 * page. Hands back the crop in the page's own pixels.
 */
export function CropSheet({ page, onDone, onCancel }: { page: Page; onDone: (rect: CropRect) => void; onCancel: () => void }) {
  const theme = useTheme();
  const window = useWindowDimensions();
  // The page drawn as large as fits, leaving room for the buttons.
  const maxW = Math.min(window.width, 640) - Spacing.four * 2;
  const maxH = window.height - 220;
  const scale = Math.min(maxW / page.width, maxH / page.height);
  const w = page.width * scale;
  const h = page.height * scale;

  const whole: Box = { left: 0, top: 0, right: w, bottom: h };
  const [box, setBox] = useState<Box>(whole);

  const responders = useMemo(() => {
    const make = (corner: Corner) => {
      let from: Box = { left: 0, top: 0, right: w, bottom: h };
      return PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        // The crop as it stands when the drag starts; each move is measured from there.
        onPanResponderGrant: () =>
          setBox((current) => {
            from = current;
            return current;
          }),
        onPanResponderMove: (_e, g) => {
          const next = { ...from };
          if (corner === 'tl' || corner === 'bl') next.left = clamp(from.left + g.dx, 0, from.right - MIN);
          else next.right = clamp(from.right + g.dx, from.left + MIN, w);
          if (corner === 'tl' || corner === 'tr') next.top = clamp(from.top + g.dy, 0, from.bottom - MIN);
          else next.bottom = clamp(from.bottom + g.dy, from.top + MIN, h);
          setBox(next);
        },
      });
    };
    return { tl: make('tl'), tr: make('tr'), bl: make('bl'), br: make('br') };
  }, [w, h]);

  function done() {
    const originX = Math.round(box.left / scale);
    const originY = Math.round(box.top / scale);
    onDone({
      originX,
      originY,
      width: Math.min(page.width - originX, Math.round((box.right - box.left) / scale)),
      height: Math.min(page.height - originY, Math.round((box.bottom - box.top) / scale)),
    });
  }

  const shade = 'rgba(0,0,0,0.55)';
  return (
    <Modal visible animationType="fade" onRequestClose={onCancel}>
      <SafeAreaView style={styles.sheet}>
        <ThemedText type="small" style={styles.hint}>
          Drag the corners to just the recipe. Leave out photos, ads or the next recipe on the page.
        </ThemedText>
        <View style={{ width: w, height: h }}>
          <Image source={{ uri: page.uri }} style={StyleSheet.absoluteFill} contentFit="fill" accessibilityLabel="The page" />
          {/* Everything outside the crop is dimmed. */}
          <View pointerEvents="none" style={[styles.shade, { backgroundColor: shade, left: 0, top: 0, width: w, height: box.top }]} />
          <View pointerEvents="none" style={[styles.shade, { backgroundColor: shade, left: 0, top: box.bottom, width: w, height: h - box.bottom }]} />
          <View pointerEvents="none" style={[styles.shade, { backgroundColor: shade, left: 0, top: box.top, width: box.left, height: box.bottom - box.top }]} />
          <View
            pointerEvents="none"
            style={[styles.shade, { backgroundColor: shade, left: box.right, top: box.top, width: w - box.right, height: box.bottom - box.top }]}
          />
          <View
            pointerEvents="none"
            style={[
              styles.frame,
              { borderColor: theme.accent, left: box.left, top: box.top, width: box.right - box.left, height: box.bottom - box.top },
            ]}
          />
          {(Object.keys(responders) as Corner[]).map((corner) => (
            <View
              key={corner}
              accessibilityLabel={`Crop corner, ${{ tl: 'top left', tr: 'top right', bl: 'bottom left', br: 'bottom right' }[corner]}`}
              {...responders[corner].panHandlers}
              style={[
                styles.handle,
                { borderColor: theme.accent },
                {
                  left: (corner[1] === 'l' ? box.left : box.right) - HANDLE / 2,
                  top: (corner[0] === 't' ? box.top : box.bottom) - HANDLE / 2,
                },
              ]}
            />
          ))}
        </View>
        <View style={styles.buttons}>
          <Button kind="secondary" title="Cancel" onPress={onCancel} style={styles.flex} />
          <Button kind="secondary" title="Reset" onPress={() => setBox(whole)} style={styles.flex} />
          <Button title="Crop" onPress={done} style={styles.flex} />
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: '#1c1714', alignItems: 'center', justifyContent: 'center', gap: Spacing.three, padding: Spacing.four },
  hint: { color: '#e8ddd3', textAlign: 'center', maxWidth: 420 },
  shade: { position: 'absolute' },
  frame: { position: 'absolute', borderWidth: 2 },
  handle: { position: 'absolute', width: HANDLE, height: HANDLE, borderRadius: HANDLE / 2, borderWidth: 3, backgroundColor: '#fff' },
  buttons: { flexDirection: 'row', gap: Spacing.two, width: '100%', maxWidth: 420 },
  flex: { flex: 1 },
});
