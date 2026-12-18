import { familySceneArt, householdCast, namesLabel, type RecipeTint } from '@homefarer/shared';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import Svg from 'react-native-svg';

import { Shape } from '@/components/avatar';
import type { Palette } from '@/constants/theme';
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
  const tint = useMemo(() => sceneTint(theme), [theme]);
  // A household bigger than the scene takes turns: who's in it changes each day.
  const today = localDay(new Date());
  const art = useMemo(
    () => (width > 0 ? familySceneArt({ width, height, cast, seed: household.id, tint, rotation: today }) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [width, height, castKey, household.id, tint, today],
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
        { height, borderColor: theme.border, backgroundColor: tint.background },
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

/**
 * The scene's colors from the theme, so it sits on the page like any other
 * card in light and dark mode: the card color for the band, a faint wash of
 * the theme's secondary color for the sprinkled sparkles, the selected color
 * for the ground, and a soft outline round everyone so dark hair and fur
 * stay visible in dark mode (and white fur in light mode).
 */
export function sceneTint(theme: Palette): RecipeTint {
  return {
    background: theme.backgroundElement,
    stencil: mix(theme.backgroundElement, theme.secondary, 0.2),
    ink: theme.textSecondary,
    ground: theme.backgroundSelected,
    outline: mix(theme.backgroundElement, theme.text, 0.22),
  };
}

/** The device's local date, as YYYY-MM-DD. */
function localDay(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** `a` with `amount` (0 to 1) of `b` mixed in. Both are #RRGGBB. */
function mix(a: string, b: string, amount: number): string {
  const channel = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  return `#${[0, 1, 2]
    .map((i) => Math.round(channel(a, i) * (1 - amount) + channel(b, i) * amount).toString(16).padStart(2, '0'))
    .join('')}`;
}

const styles = StyleSheet.create({
  frame: { borderRadius: 18, borderWidth: 1, overflow: 'hidden', width: '100%' },
  pressed: { opacity: 0.85, transform: [{ scale: 0.99 }] },
});
