import { householdCast, ROOM_SCENE, type CastMember, roomSceneArt, roomStyleFor, sceneMomentFor } from '@homefarer/shared';
import { Image } from 'expo-image';
import { useId, useMemo, useState, type ReactNode } from 'react';
import { StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, Mask, Rect, Stop } from 'react-native-svg';

import { Shape } from '@/components/avatar';
import { localDay } from '@/components/family-scene';
import { isPlace, PLACE_SCENES, ROOM_SCENE_STYLES, SCENE_MOMENT_LAYERS, type SceneSpot } from '@/constants/room-scenes';
import type { RoomId } from '@/constants/theme';
import { useWall } from '@/components/room-backdrop';
import { useScheme } from '@/hooks/use-theme';
import { useAppearance } from '@/lib/appearance';
import { useMe } from '@/lib/queries';

/**
 * A room's scene: the painted room in the person's theme and mode, with their own household drawn into it from
 * everyone's avatars. A big household takes turns, day by day, like Home's scene. Cropped from the sides and the
 * top to fit its frame, with the floor always showing: the image and the people crop the same way, so they stay
 * together at any size. It's furnished in the person's chosen style (or the day's, when they mix it up), with the
 * season's touch laid over it when they've turned that on.
 */
export function RoomScene({ room, style }: { room: SceneSpot; style?: StyleProp<ViewStyle> }) {
  const me = useMe();
  const household = me.data?.households[0];
  const user = me.data?.user;
  // On your own, it's just you; in a household, everyone, people first.
  const cast = useMemo(
    () =>
      household
        ? householdCast(household.members, household.pets)
        : user
          ? householdCast([{ userId: user.id, name: user.name, avatar: user.avatar }])
          : [],
    [household, user],
  );
  return <PaintedRoom room={room} cast={cast} seed={household?.id ?? user?.id ?? 'house'} style={style} />;
}

/**
 * A room's scene with whoever is passed in drawn into it, for screens with no household behind them yet, such as
 * signing in. `RoomScene` is this with the person's own household.
 */
export function PaintedRoom({
  room,
  cast,
  seed,
  style,
}: {
  room: SceneSpot;
  cast: CastMember[];
  seed: string;
  style?: StyleProp<ViewStyle>;
}) {
  const { theme, roomStyle, seasonal } = useAppearance();
  const scheme = useScheme();
  const day = localDay(new Date());

  const [size, setSize] = useState({ width: 0, height: 0 });
  const art = useMemo(
    () => roomSceneArt({ room, cast, seed, rotation: day, ink: scheme === 'dark' ? '#FFFFFFCC' : '#00000059' }),
    [room, cast, seed, day, scheme],
  );

  // The extra places come in one furnishing; the rooms in the person's style, or the day's.
  const source = isPlace(room) ? PLACE_SCENES[theme][scheme][room] : ROOM_SCENE_STYLES[roomStyleFor(roomStyle, room, day, seed)][theme][scheme][room as RoomId];
  const moment = seasonal ? sceneMomentFor(day) : null;

  const painting = (
    <>
      <Image
        source={source}
        contentFit="cover"
        contentPosition="bottom"
        transition={0}
        cachePolicy="memory-disk"
        style={StyleSheet.absoluteFill}
      />
      {art.nodes.length ? (
        <Svg
          style={StyleSheet.absoluteFill}
          width="100%"
          height="100%"
          viewBox={`0 0 ${ROOM_SCENE.width} ${ROOM_SCENE.height}`}
          // The same crop as the image: centred across, anchored to the floor.
          preserveAspectRatio="xMidYMax slice">
          {art.nodes.map((node, i) => (
            <Shape key={i} node={node} />
          ))}
        </Svg>
      ) : null}
      {moment ? (
        <Image
          source={SCENE_MOMENT_LAYERS[moment][scheme]}
          contentFit="cover"
          contentPosition="bottom"
          transition={0}
          cachePolicy="memory-disk"
          style={StyleSheet.absoluteFill}
        />
      ) : null}
    </>
  );

  return (
    <View
      style={[styles.frame, style]}
      onLayout={(e: LayoutChangeEvent) => {
        const { width, height } = e.nativeEvent.layout;
        if (width !== size.width || height !== size.height) setSize({ width, height });
      }}
      accessible={false}
      importantForAccessibility="no-hide-descendants">
      {size.width > size.height * PAINTED_ASPECT + 1 ? (
        <WideScene room={room} width={size.width} height={size.height}>
          {painting}
        </WideScene>
      ) : (
        painting
      )}
    </View>
  );
}

/** The scenes are painted three times as wide as they are tall. */
const PAINTED_ASPECT = ROOM_SCENE.width / ROOM_SCENE.height;

/**
 * On a screen wider than the painting, the scene keeps its own size in the middle instead of being blown up and
 * cropped, and the room's wall carries on either side of it: the same colours from top to floor, with the
 * painting's edges fading into them.
 */
function WideScene({ room, width, height, children }: { room: SceneSpot; width: number; height: number; children: ReactNode }) {
  const wall = useWall(room);
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const inner = height * PAINTED_ASPECT;
  const left = (width - inner) / 2;
  const fade = Math.min(inner * 0.18, 200);
  return (
    <>
      <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
        <Defs>
          <LinearGradient id={`wall${id}`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset={0} stopColor={wall.top} />
            <Stop offset={1} stopColor={wall.bottom} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#wall${id})`} />
      </Svg>
      <View style={[styles.painting, { left, width: inner }]}>{children}</View>
      {/* The painting's edges, fading into the wall: the wall drawn again over each edge, see-through towards the middle. */}
      <Svg style={StyleSheet.absoluteFill} width={width} height={height} pointerEvents="none">
        <Defs>
          <LinearGradient id={`wallv${id}`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset={0} stopColor={wall.top} />
            <Stop offset={1} stopColor={wall.bottom} />
          </LinearGradient>
          <LinearGradient id={`l${id}`} x1="0" y1="0" x2="1" y2="0">
            <Stop offset={0} stopColor="#FFFFFF" stopOpacity={1} />
            <Stop offset={1} stopColor="#FFFFFF" stopOpacity={0} />
          </LinearGradient>
          <LinearGradient id={`r${id}`} x1="0" y1="0" x2="1" y2="0">
            <Stop offset={0} stopColor="#FFFFFF" stopOpacity={0} />
            <Stop offset={1} stopColor="#FFFFFF" stopOpacity={1} />
          </LinearGradient>
          <Mask id={`m${id}`} x="0" y="0" width={width} height={height} maskUnits="userSpaceOnUse">
            <Rect x={left - 1} y="0" width={fade} height={height} fill={`url(#l${id})`} />
            <Rect x={left + inner - fade + 1} y="0" width={fade} height={height} fill={`url(#r${id})`} />
          </Mask>
        </Defs>
        <Rect x="0" y="0" width={width} height={height} fill={`url(#wallv${id})`} mask={`url(#m${id})`} />
      </Svg>
    </>
  );
}

const styles = StyleSheet.create({
  frame: { overflow: 'hidden' },
  painting: { position: 'absolute', top: 0, bottom: 0 },
});
