import { familySceneArt, householdCast, namesLabel } from '@homefarer/shared';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import Svg from 'react-native-svg';

import { Shape } from '@/components/avatar';
import { useTheme } from '@/hooks/use-theme';
import type { Household } from '@/lib/api';

/**
 * The whole household hanging out together, in a little framed scene. The
 * frame is a button: it opens whatever `onPress` says (Home opens the
 * household). Fills the width it's given.
 */
export function FamilyScene({
  household,
  height = 120,
  onPress,
  style,
}: {
  household: Household;
  height?: number;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  const [width, setWidth] = useState(0);
  const cast = useMemo(() => householdCast(household.members, household.pets), [household.members, household.pets]);
  const castKey = JSON.stringify(cast);
  const art = useMemo(
    () => (width > 0 ? familySceneArt({ width, height, cast, seed: household.id }) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [width, height, castKey, household.id],
  );

  function onLayout(e: LayoutChangeEvent) {
    const w = Math.round(e.nativeEvent.layout.width);
    if (w !== width) setWidth(w);
  }

  const everyone = namesLabel([...household.members.map((m) => m.name.split(' ')[0]!), ...household.pets.map((p) => p.name)]);
  return (
    <Pressable
      onPress={onPress}
      onLayout={onLayout}
      accessibilityRole="button"
      accessibilityLabel={`${household.name}: ${everyone}. Opens the household.`}
      style={({ pressed }) => [
        styles.frame,
        { height, borderColor: theme.border, backgroundColor: art?.tint.background ?? theme.backgroundElement },
        pressed ? styles.pressed : null,
        style,
      ]}>
      {art ? (
        <View style={StyleSheet.absoluteFill} pointerEvents="none" importantForAccessibility="no-hide-descendants">
          <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
            {art.nodes.map((node, i) => (
              <Shape key={i} node={node} />
            ))}
          </Svg>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  frame: { borderRadius: 18, borderWidth: 1, overflow: 'hidden', width: '100%' },
  pressed: { opacity: 0.85, transform: [{ scale: 0.99 }] },
});
