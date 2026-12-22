import { COOK_SCENE, cookSceneShapes, namesLabel, type CookCast, type CookScene, type CookSceneTint } from '@homefarer/shared';
import { useMemo, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import Svg from 'react-native-svg';

import { Shape } from '@/components/avatar';
import { mix } from '@/constants/theme';
import { useScheme, useTheme } from '@/hooks/use-theme';

const LABEL: Record<CookScene, string> = {
  gather: 'getting everything out',
  chop: 'getting the prep done',
  prepped: 'with everything prepped',
  simmer: 'at the stove',
  waiting: 'waiting on the timer',
  reading: 'reading the recipe',
  leaving: 'by the stove',
  dinner: 'sitting down to eat',
};

/** The kitchen scenes' colours, from the theme. */
export function useCookTint(): CookSceneTint {
  const theme = useTheme();
  const night = useScheme() === 'dark';
  return useMemo(
    () => ({
      wall: theme.backgroundElement,
      tile: mix(theme.backgroundElement, theme.tint, 0.1),
      ground: theme.backgroundSelected,
      outline: mix(theme.backgroundElement, theme.text, 0.22),
      ink: theme.textSecondary,
      night,
    }),
    [theme, night],
  );
}

/**
 * A kitchen scene in cook mode, with the household in it and whoever is cooking doing the cooking. Fills the width
 * it's given; `height` crops it from the top, keeping the floor and the family.
 */
export function CookSceneView({
  scene,
  cast,
  height,
  style,
}: {
  scene: CookScene;
  cast: CookCast;
  height?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  const [width, setWidth] = useState(0);
  const tint = useCookTint();
  const nodes = useMemo(() => cookSceneShapes(scene, cast, tint), [scene, cast, tint]);
  const shown = height ?? width * (COOK_SCENE.height / COOK_SCENE.width);

  function onLayout(e: LayoutChangeEvent) {
    const w = Math.round(e.nativeEvent.layout.width);
    if (w !== width) setWidth(w);
  }

  const [first, ...rest] = cast.names;
  const label = `${namesLabel([first!, ...rest])} ${LABEL[scene]}`;
  return (
    <View
      onLayout={onLayout}
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      style={[styles.frame, { height: shown || undefined, borderColor: theme.border, backgroundColor: tint.wall }, style]}>
      {width > 0 ? (
        <Svg width={width} height={shown} viewBox={`0 0 ${COOK_SCENE.width} ${COOK_SCENE.height}`} preserveAspectRatio="xMidYMax slice">
          {nodes.map((node, i) => (
            <Shape key={i} node={node} />
          ))}
        </Svg>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { width: '100%', borderRadius: 18, borderWidth: 1, overflow: 'hidden' },
});
