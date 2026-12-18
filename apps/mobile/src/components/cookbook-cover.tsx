import { COOKBOOK_PAGE, cookbookCoverArt, type CastMember, type CookbookCover, type CookbookPaletteName } from '@homefarer/shared';
import { memo, useMemo } from 'react';
import { View } from 'react-native';
import Svg, { ClipPath, Defs, G, Rect, Text as SvgText } from 'react-native-svg';

import { Shape } from '@/components/avatar';

/** Splits a title into lines of about `max` characters, the way the PDF wraps it. */
function wrap(text: string, max: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (line && (line + ' ' + word).length > max) {
      lines.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  return lines.slice(0, 3);
}

/**
 * The cookbook's cover as it will print: the same shapes the server draws into the PDF, with the title set over
 * them. Drawn at any width, always A4 in shape.
 */
export const CookbookCoverPreview = memo(function CookbookCoverPreview({
  cover,
  palette,
  cast,
  ingredients,
  seed,
  title,
  subtitle,
  kicker,
  width,
  plaque,
}: {
  cover: CookbookCover;
  palette: CookbookPaletteName;
  cast: CastMember[];
  ingredients: string[][];
  seed: string;
  title: string;
  subtitle?: string;
  kicker?: string;
  width: number;
  /** The names on the portrait's plaque. */
  plaque?: string;
}) {
  const art = useMemo(() => cookbookCoverArt({ cover, palette, cast, ingredients, seed }), [cover, palette, cast, ingredients, seed]);
  const { width: w, height: h } = COOKBOOK_PAGE;
  const p = art.palette;
  const box = art.title;
  const mid = box.x + box.width / 2;
  const wreath = cover === 'wreath';
  const size = wreath ? 34 : 46;
  const lines = wrap(title, wreath ? 14 : 18);
  const kickerY = box.y + 9;
  const titleTop = box.y + 24 + size * 0.85;
  const lineHeight = size * 0.98;
  const afterTitle = titleTop + (lines.length - 1) * lineHeight;
  const id = `cover-${cover}-${palette}`;
  return (
    <View
      style={{ width, height: (width * h) / w, borderRadius: 6, overflow: 'hidden' }}
      accessibilityLabel={`${title} cover`}>
      <Svg width="100%" height="100%" viewBox={`0 0 ${w} ${h}`}>
        <Defs>
          <ClipPath id={id}>
            <Rect x={0} y={0} width={w} height={h} />
          </ClipPath>
        </Defs>
        <G clipPath={`url(#${id})`}>
          {art.nodes.map((node, i) => (
            <Shape key={i} node={node} />
          ))}
        </G>
        {kicker ? (
          <SvgText x={mid} y={kickerY} fill={p.softInk} fontSize={10} fontWeight="700" letterSpacing={3} textAnchor="middle">
            {kicker.toUpperCase()}
          </SvgText>
        ) : null}
        {lines.map((line, i) => (
          <SvgText key={i} x={mid} y={titleTop + i * lineHeight} fill={p.ink} fontSize={size} fontWeight="600" fontFamily="Georgia, 'Times New Roman', serif" textAnchor="middle">
            {line}
          </SvgText>
        ))}
        {subtitle ? (
          <SvgText x={mid} y={afterTitle + 30} fill={p.softInk} fontSize={15} fontStyle="italic" fontFamily="Georgia, serif" textAnchor="middle">
            {subtitle}
          </SvgText>
        ) : null}
        {art.plaque && plaque ? (
          <SvgText x={art.plaque.x + art.plaque.width / 2} y={art.plaque.y + art.plaque.height / 2 + 3.5} fill="#4A3410" fontSize={9} fontWeight="700" textAnchor="middle">
            {plaque}
          </SvgText>
        ) : null}
      </Svg>
    </View>
  );
});
