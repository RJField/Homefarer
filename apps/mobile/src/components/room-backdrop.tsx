import { Image } from 'expo-image';
import { useId } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';

import { isPlace, PLACE_WALLS, ROOM_STENCILS, ROOM_WALLS, type SceneSpot } from '@/constants/room-scenes';
import type { RoomId } from '@/constants/theme';
import { useScheme, useTheme } from '@/hooks/use-theme';
import { useAppearance } from '@/lib/appearance';

/** How far down the page the room's wall carries on below its scene before it has faded into the page. */
const BLEED = 520;
/** The stencil tile, 600 by 190, the same scale as the scene so the motifs line up in size. */
const TILE_ASPECT = 600 / 190;

/** Gradient ids have to be unique on the page, and React's ids have colons in them. */
const useSvgId = (name: string) => name + useId().replace(/[^a-zA-Z0-9]/g, '');

/**
 * Behind a room's screen: its wall, stencilled with the room's motifs and lit by its lamp, carrying on from the
 * bottom of its scene (`from`) and fading softly into the page. Purely decoration, so it's hidden from screen readers
 * and never takes a touch.
 */
export function RoomBackdrop({ room, from }: { room: SceneSpot; from: number }) {
  const { theme: themeName } = useAppearance();
  const scheme = useScheme();
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const wall = useWall(room);
  // The extra places have no stencil of their own: their wall carries on plain.
  const stencil = isPlace(room) ? null : ROOM_STENCILS[themeName][scheme][room];
  const height = from + BLEED;
  const tile = width / TILE_ASPECT;
  const tiles = stencil ? Math.max(1, Math.ceil(height / tile)) : 0;
  const fade = useSvgId('fade');
  const glow = useSvgId('glow');
  const start = from / height;

  return (
    <View
      pointerEvents="none"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={[styles.backdrop, { height, backgroundColor: wall.bottom }]}>
      {Array.from({ length: tiles }, (_, i) => (
        <Image
          key={i}
          source={stencil}
          contentFit="fill"
          transition={0}
          cachePolicy="memory-disk"
          style={{ width, height: tile }}
        />
      ))}
      <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
        <Defs>
          <LinearGradient id={fade} x1="0" y1="0" x2="0" y2="1">
            <Stop offset={start} stopColor={theme.background} stopOpacity={0} />
            <Stop offset={start + (1 - start) * 0.45} stopColor={theme.background} stopOpacity={0.6} />
            <Stop offset={1} stopColor={theme.background} stopOpacity={1} />
          </LinearGradient>
          <RadialGradient id={glow} cx="50%" cy={from} r={Math.max(260, width * 0.45)} gradientUnits="userSpaceOnUse">
            <Stop offset={0} stopColor={wall.glow} stopOpacity={scheme === 'dark' ? 0.16 : 0.22} />
            <Stop offset={1} stopColor={wall.glow} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${glow})`} />
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${fade})`} />
      </Svg>
    </View>
  );
}

/** The bottom of a room's scene, fading into the wall below it, so the scene has no edge. */
export function SceneFade({ room }: { room: SceneSpot }) {
  const wall = useWall(room);
  const id = useSvgId('scenefade');
  return (
    <Svg pointerEvents="none" style={StyleSheet.absoluteFill} width="100%" height="100%">
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <Stop offset={0.7} stopColor={wall.bottom} stopOpacity={0} />
          <Stop offset={1} stopColor={wall.bottom} stopOpacity={1} />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${id})`} />
    </Svg>
  );
}

/**
 * The scene's height on this screen: the full width at 3:1, but at least 190 tall on a phone (the sides crop, the
 * household stays in the middle) and no taller than 300 on a wide screen, where it keeps that size in the middle
 * of the wall (see `RoomScene`).
 */
export function useSceneHeight(aspect: number): number {
  const { width } = useWindowDimensions();
  return Math.round(Math.min(Math.max(width / aspect, 190), 300));
}

/** The colours a room's (or a place's) scene is painted with, in the person's theme and mode. */
export function useWall(room: SceneSpot): { top: string; bottom: string; glow: string } {
  const { theme: themeName } = useAppearance();
  const scheme = useScheme();
  return isPlace(room) ? PLACE_WALLS[themeName][scheme][room] : ROOM_WALLS[themeName][scheme][room as RoomId];
}

const styles = StyleSheet.create({
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, overflow: 'hidden' },
});
