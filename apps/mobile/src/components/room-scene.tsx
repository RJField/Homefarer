import { householdCast, ROOM_SCENE, roomSceneArt } from '@homefarer/shared';
import { Image } from 'expo-image';
import { useMemo } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg from 'react-native-svg';

import { Shape } from '@/components/avatar';
import { localDay } from '@/components/family-scene';
import { ROOM_SCENES } from '@/constants/room-scenes';
import type { RoomId } from '@/constants/theme';
import { useScheme } from '@/hooks/use-theme';
import { useAppearance } from '@/lib/appearance';
import { useMe } from '@/lib/queries';

/**
 * A room's scene: the painted room in the person's theme and mode, with their own household drawn into it from
 * everyone's avatars. A big household takes turns, day by day, like Home's scene. Cropped from the sides and the
 * top to fit its frame, with the floor always showing: the image and the people crop the same way, so they stay
 * together at any size.
 */
export function RoomScene({ room, style }: { room: RoomId; style?: StyleProp<ViewStyle> }) {
  const { theme } = useAppearance();
  const scheme = useScheme();
  const me = useMe();
  const household = me.data?.households[0];
  const user = me.data?.user;
  const day = localDay(new Date());

  const art = useMemo(() => {
    // On your own, it's just you; in a household, everyone, people first.
    const cast = household
      ? householdCast(household.members, household.pets)
      : user
        ? householdCast([{ userId: user.id, name: user.name, avatar: user.avatar }])
        : [];
    return roomSceneArt({
      room,
      cast,
      seed: household?.id ?? user?.id ?? 'house',
      rotation: day,
      ink: scheme === 'dark' ? '#FFFFFFCC' : '#00000059',
    });
  }, [room, household, user, day, scheme]);

  return (
    <View style={[styles.frame, style]} accessible={false} importantForAccessibility="no-hide-descendants">
      <Image
        source={ROOM_SCENES[theme][scheme][room]}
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
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { overflow: 'hidden' },
});
