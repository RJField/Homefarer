import { Image } from 'expo-image';
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ROOM_SCENES } from '@/constants/room-scenes';
import { roomPalette, Spacing, type Room } from '@/constants/theme';
import { useScheme } from '@/hooks/use-theme';
import { useAppearance } from '@/lib/appearance';
import { ROOM_ORDER, ROOMS, roomHref } from '@/lib/rooms';

const ALL: Room[] = ['house', ...ROOM_ORDER];

/**
 * The room switcher: a sheet over the screen, opened from a room's name. It lists the house and every room with its
 * scene, so you can go anywhere in one tap without leaving what you were doing until you pick.
 */
export function RoomSwitcher({ visible, current, onClose }: { visible: boolean; current: Room; onClose: () => void }) {
  const { theme } = useAppearance();
  const scheme = useScheme();
  const insets = useSafeAreaInsets();
  const base = roomPalette(theme, scheme, 'house');

  const go = (room: Room) => {
    onClose();
    if (room !== current) router.navigate(roomHref(room));
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable accessibilityLabel="Close" onPress={onClose} style={styles.scrim} />
      <View pointerEvents="box-none" style={styles.anchor}>
        <View
          accessibilityViewIsModal
          style={[styles.sheet, { backgroundColor: base.background, borderColor: base.border, paddingBottom: insets.bottom + Spacing.three }]}>
          <ThemedText type="smallBold" themeColor="textSecondary" style={styles.heading}>
            Go to
          </ThemedText>
          {ALL.map((room) => {
            const lit = roomPalette(theme, scheme, room);
            const here = room === current;
            const name = room === 'house' ? 'Home' : ROOMS[room].name;
            const pillar = room === 'house' ? 'What needs you, and the whole house' : ROOMS[room].pillar;
            return (
              <Pressable
                key={room}
                accessibilityRole="button"
                accessibilityState={{ selected: here }}
                accessibilityLabel={here ? `${name}, you're here` : name}
                onPress={() => go(room)}
                style={({ pressed }) => [
                  styles.row,
                  { backgroundColor: here ? lit.backgroundSelected : 'transparent' },
                  pressed && styles.pressed,
                ]}>
                {room === 'house' ? (
                  <View style={[styles.thumb, styles.house, { backgroundColor: lit.backgroundSelected }]}>
                    <SymbolView name={{ ios: 'house', android: 'home', web: 'home' }} tintColor={lit.tint} size={24} />
                  </View>
                ) : (
                  <Image
                    source={ROOM_SCENES[theme][scheme][room]}
                    contentFit="cover"
                    contentPosition="bottom"
                    transition={0}
                    accessible={false}
                    style={[styles.thumb, { backgroundColor: lit.backgroundSelected }]}
                  />
                )}
                <View style={styles.flex}>
                  <ThemedText type="smallBold" style={{ color: lit.tint }}>
                    {name}
                  </ThemedText>
                  <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                    {pillar}
                  </ThemedText>
                </View>
                {here ? (
                  <ThemedText type="small" themeColor="textSecondary">
                    Here
                  </ThemedText>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(0,0,0,0.45)' },
  anchor: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  sheet: {
    width: '100%',
    maxWidth: 520,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    padding: Spacing.three,
    gap: Spacing.one,
  },
  heading: { paddingHorizontal: Spacing.two, paddingBottom: Spacing.one },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, padding: Spacing.two, borderRadius: Spacing.three, minHeight: 64 },
  pressed: { opacity: 0.8 },
  thumb: { width: 84, height: 48, borderRadius: 10, overflow: 'hidden' },
  house: { alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1, minWidth: 0 },
});
