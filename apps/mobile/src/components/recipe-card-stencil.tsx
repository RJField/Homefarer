import { recipeMotifs, recipeTint, stencilShapes, RECIPE_TINTS, type RecipeTintName } from '@homefarer/shared';
import { useId, useMemo, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { Shape } from '@/components/avatar';
import { useScheme, useTheme } from '@/hooks/use-theme';

/**
 * The stencil's colour on dark cards: each recipe tint, softened. On light cards the tint's own ink is used, since it
 * is already a gentle shade once it's mixed into the card.
 */
const DARK_STENCIL: Record<RecipeTintName, string> = {
  apricot: '#D9A07C',
  sage: '#9DBB8C',
  sky: '#8FA6CC',
  butter: '#D6BE7A',
  rose: '#C994AC',
};

/** How much of the stencil colour shows through the card. Kept low: the card's text comes first. */
const STRENGTH = { light: 0.11, dark: 0.13 } as const;
/** Bolder, for a stencil that stands in for a recipe's photo with nothing written over it. */
const PICTURE_STRENGTH = { light: 0.3, dark: 0.38 } as const;

/** Mixes `color` into `base`, `amount` of the way. Both are #RRGGBB. */
function mix(base: string, color: string, amount: number): string {
  const channel = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  const out = [0, 1, 2].map((i) => Math.round(channel(base, i) + (channel(color, i) - channel(base, i)) * amount));
  return `#${out.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

/**
 * A faint stencil of the recipe's own ingredients behind its card in the recipe list, in a mellow colour picked from
 * the recipe, the same tint as its header. It fades out under the text on the left so the title always reads first.
 * Purely decoration: hidden from screen readers and never takes a touch. Where it stands in for a picture, with no
 * text over it, `picture` draws it bolder and without the fade.
 */
export function RecipeCardStencil({ recipeId, ingredients, picture = false }: { recipeId: string; ingredients: string[]; picture?: boolean }) {
  const theme = useTheme();
  const scheme = useScheme();
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const fade = 'cardfade' + useId().replace(/[^a-zA-Z0-9]/g, '');

  const card = theme.backgroundElement;
  const ingredientsKey = ingredients.join('\n');
  const nodes = useMemo(() => {
    if (!size) return null;
    const name = recipeTint(recipeId);
    const ink = scheme === 'dark' ? DARK_STENCIL[name] : RECIPE_TINTS[name].ink;
    const tint = { ...RECIPE_TINTS[name], background: card, stencil: mix(card, ink, picture ? PICTURE_STRENGTH[scheme] : STRENGTH[scheme]) };
    return stencilShapes(recipeMotifs(ingredients), size.width, size.height, tint, recipeId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size, recipeId, ingredientsKey, scheme, card, picture]);

  function onLayout(e: LayoutChangeEvent) {
    const { width, height } = e.nativeEvent.layout;
    if (!size || Math.abs(size.width - width) > 0.5 || Math.abs(size.height - height) > 0.5) setSize({ width, height });
  }

  return (
    <View
      pointerEvents="none"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      onLayout={onLayout}
      style={StyleSheet.absoluteFill}>
      {nodes && size ? (
        <Svg width={size.width} height={size.height} viewBox={`0 0 ${size.width} ${size.height}`}>
          {nodes.map((node, i) => (
            <Shape key={i} node={node} />
          ))}
          <Defs>
            <LinearGradient id={fade} x1="0" y1="0" x2="1" y2="0">
              <Stop offset={0} stopColor={card} stopOpacity={0.55} />
              <Stop offset={0.6} stopColor={card} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          {picture ? null : <Rect x="0" y="0" width={size.width} height={size.height} fill={`url(#${fade})`} />}
        </Svg>
      ) : null}
    </View>
  );
}
