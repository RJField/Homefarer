import type { HouseholdMember } from '@homefarer/shared';
import { SymbolView } from 'expo-symbols';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { AvatarView, personKind } from '@/components/avatar';
import { mix } from '@/constants/theme';
import { useRoomColors, useTheme } from '@/hooks/use-theme';
import type { ChatSummary } from '@/lib/api';
import { useMe } from '@/lib/queries';

/** Everyone in the person's households, by user id, with their avatars. */
export function usePeople(): Map<string, HouseholdMember> {
  const me = useMe();
  return useMemo(() => new Map(me.data?.households.flatMap((h) => h.members.map((m) => [m.userId, m] as const)) ?? []), [me.data]);
}

/** How far to zoom into a whole-body avatar for a round face: its head is centred at (60, 30) of 120. */
const FACE_ZOOM = 1.8;

/** One person's avatar in a round frame, or their initial while the household hasn't loaded. */
export function PersonAvatar({ userId, size = 32, ring }: { userId: string | null; size?: number; ring?: string }) {
  const theme = useTheme();
  const person = usePeople().get(userId ?? '');
  return (
    <View
      style={[
        styles.round,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: theme.backgroundSelected,
        },
        ring ? { borderWidth: 2, borderColor: ring } : null,
      ]}>
      {person ? (
        <AvatarView
          avatar={person.avatar}
          fallbackKind={personKind(person.role)}
          seed={person.userId}
          size={size * FACE_ZOOM}
          style={{
            position: 'absolute',
            left: size * (0.5 - FACE_ZOOM / 2),
            top: size * (0.5 - FACE_ZOOM / 4) + size * 0.04,
          }}
        />
      ) : null}
    </View>
  );
}

/**
 * What a chat looks like in the list: a house for the whole household, a basket in the pantry's colour for a
 * shopping trip, the other person's face for a chat between two, and two faces for a group.
 */
export function ChatAvatar({ chat, myId, size = 44 }: { chat: Pick<ChatSummary, 'kind' | 'members'>; myId?: string; size?: number }) {
  const theme = useTheme();
  const rooms = useRoomColors();
  if (chat.kind === 'household' || chat.kind === 'trip') {
    const color = chat.kind === 'trip' ? rooms.pantry : theme.tint;
    return (
      <View
        style={[
          styles.round,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: mix(theme.backgroundElement, color, 0.18),
          },
        ]}>
        <SymbolView
          name={chat.kind === 'trip' ? { ios: 'cart', android: 'shopping_cart', web: 'shopping_cart' } : { ios: 'house', android: 'home', web: 'home' }}
          tintColor={color}
          size={size * 0.48}
        />
      </View>
    );
  }
  const others = chat.members.filter((m) => m.userId !== myId);
  if (others.length <= 1) return <PersonAvatar userId={others[0]?.userId ?? null} size={size} />;
  const small = Math.round(size * 0.68);
  return (
    <View style={{ width: size, height: size }}>
      <PersonAvatar userId={others[0]!.userId} size={small} />
      <View style={[styles.second, { left: size - small, top: size - small }]}>
        <PersonAvatar userId={others[1]!.userId} size={small} ring={theme.backgroundElement} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  round: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  second: { position: 'absolute' },
});
