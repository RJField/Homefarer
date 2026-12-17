import { namesLabel, recipeHeaderArt, RECIPE_TITLE_INK, type CastMember, type SceneBox } from '@homefarer/shared';
import { useMemo, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Svg from 'react-native-svg';

import { Shape } from '@/components/avatar';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';

/** Wider than this, the family stands beside the title instead of under it. */
const SIDE_BY_SIDE = 560;
/** How tall the family's scene is. */
const SCENE_HEIGHT = 150;
/** The strip they stand on. */
const GROUND = 12;

/**
 * The top of a recipe: its ingredients as a stencil across a soft band, the
 * title over it, and the family in a little scene, cooking at the stove or
 * gathered at the table. Same art as the recipe's PDF.
 */
export function RecipeHeader({
  recipeId,
  title,
  kicker,
  facts,
  ingredients,
  cast,
  cookId,
}: {
  recipeId: string;
  title: string;
  /** Small line above the title, such as the household's name. */
  kicker: string | null;
  facts: string | null;
  ingredients: string[];
  cast: CastMember[];
  cookId: string | null;
}) {
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const wide = (size?.width ?? 0) >= SIDE_BY_SIDE;
  const withScene = cast.length > 0;

  // The page passes fresh arrays on every render; compare what's in them.
  const castKey = JSON.stringify(cast);
  const ingredientsKey = ingredients.join('\n');
  const art = useMemo(() => {
    if (!size) return null;
    const { width, height } = size;
    const scene: SceneBox | null = !withScene
      ? null
      : wide
        ? { x: width * 0.5, y: Spacing.four, width: width * 0.5 - Spacing.three, height: height - Spacing.four - GROUND }
        : { x: Spacing.three, y: height - GROUND - SCENE_HEIGHT, width: width - Spacing.three * 2, height: SCENE_HEIGHT };
    return recipeHeaderArt({ width, height, ingredients, cast, scene, cookId, seed: recipeId });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size, wide, withScene, ingredientsKey, castKey, cookId, recipeId]);

  function onLayout(e: LayoutChangeEvent) {
    const { width, height } = e.nativeEvent.layout;
    if (!size || Math.abs(size.width - width) > 0.5 || Math.abs(size.height - height) > 0.5) setSize({ width, height });
  }

  const sceneLabel = art?.names.length ? `${namesLabel(art.names)} in the kitchen` : undefined;

  return (
    <View
      onLayout={onLayout}
      style={[styles.band, { backgroundColor: art?.tint.background ?? '#F4EFE8' }, wide ? styles.row : null]}>
      {art && size ? (
        <View
          style={StyleSheet.absoluteFill}
          accessible={!!sceneLabel}
          accessibilityRole={sceneLabel ? 'image' : undefined}
          accessibilityLabel={sceneLabel}
          importantForAccessibility={sceneLabel ? 'yes' : 'no-hide-descendants'}>
          <Svg width={size.width} height={size.height} viewBox={`0 0 ${size.width} ${size.height}`}>
            {art.nodes.map((node, i) => (
              <Shape key={i} node={node} />
            ))}
          </Svg>
        </View>
      ) : null}
      <View style={[styles.text, wide ? styles.textWide : null]} pointerEvents="none">
        {kicker ? (
          <ThemedText type="smallBold" style={[styles.kicker, { color: art?.tint.ink ?? RECIPE_TITLE_INK }]}>
            {kicker.toUpperCase()}
          </ThemedText>
        ) : null}
        <ThemedText type="subtitle" accessibilityRole="header" style={styles.title}>
          {title}
        </ThemedText>
        {facts ? (
          <ThemedText type="small" style={styles.facts}>
            {facts}
          </ThemedText>
        ) : null}
      </View>
      {withScene ? <View style={wide ? styles.sceneWide : styles.scene} /> : <View style={styles.noScene} />}
    </View>
  );
}

const styles = StyleSheet.create({
  band: { borderRadius: Spacing.three, overflow: 'hidden' },
  row: { flexDirection: 'row', minHeight: 240 },
  text: { padding: Spacing.four, paddingBottom: Spacing.two, gap: Spacing.one },
  textWide: { flex: 1, paddingBottom: Spacing.four },
  kicker: { fontSize: 11, letterSpacing: 1.2 },
  title: { fontSize: 28, lineHeight: 34, color: RECIPE_TITLE_INK },
  facts: { color: '#4A505B' },
  scene: { height: SCENE_HEIGHT + GROUND },
  sceneWide: { width: '48%' },
  noScene: { height: Spacing.three },
});
