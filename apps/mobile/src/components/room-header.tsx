import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { RoomSwitcher } from '@/components/room-switcher';
import { ThemedText } from '@/components/themed-text';
import { ROOM_SCENES } from '@/constants/room-scenes';
import { MaxContentWidth, roomPalette, Spacing, type RoomId } from '@/constants/theme';
import { useRoomTab, useScheme, useTheme } from '@/hooks/use-theme';
import { useAppearance } from '@/lib/appearance';
import { ROOMS } from '@/lib/rooms';

/** The scenes are painted three times as wide as they are tall, with the figures in the middle third. */
export const SCENE_ASPECT = 3;

/**
 * The top of a room's own screens: its name, what it's for, and its scene in the person's theme.
 * It scrolls away with the page; the room's tabs below it stay (see `RoomTabs`).
 */
export function RoomIntro() {
  const at = useRoomTab();
  const theme = useTheme();
  const scheme = useScheme();
  const { theme: themeName } = useAppearance();
  const [switching, setSwitching] = useState(false);
  if (!at) return null;
  const info = ROOMS[at.room];

  return (
    <View style={styles.intro}>
      {/* The room's name opens the room switcher, in the same place in every room. */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${info.name}, ${info.pillar}. Go to another room`}
        onPress={() => setSwitching(true)}
        style={({ pressed }) => [styles.nameButton, pressed && styles.pressed]}>
        <View accessibilityRole="header">
          <View style={styles.nameRow}>
            <ThemedText type="subtitle" style={styles.name}>
              {info.name}
            </ThemedText>
            <ThemedText style={[styles.chevron, { color: theme.tint }]}>⌄</ThemedText>
          </View>
          <ThemedText type="small" themeColor="textSecondary">
            {info.pillar}
          </ThemedText>
        </View>
      </Pressable>
      <RoomSwitcher visible={switching} current={at.room} onClose={() => setSwitching(false)} />
      <Image
        source={ROOM_SCENES[themeName][scheme][at.room]}
        contentFit="cover"
        // The floor line always shows; any crop comes off the sky.
        contentPosition="bottom"
        transition={0}
        cachePolicy="memory-disk"
        accessible={false}
        style={[styles.scene, { backgroundColor: theme.backgroundSelected }]}
      />
    </View>
  );
}

/**
 * The room's tabs, pinned to the top of the screen while the page scrolls under them, so the way around never moves.
 * Once the scene has scrolled away (`compact`), the room's name joins them, so you still know where you are.
 */
export function RoomTabs({ compact }: { compact: boolean }) {
  const at = useRoomTab();
  const theme = useTheme();
  const [switching, setSwitching] = useState(false);
  if (!at) return null;
  const info = ROOMS[at.room];

  return (
    <View style={[styles.bar, { backgroundColor: theme.background, borderBottomColor: theme.border }]}>
      <View style={styles.barInner}>
        {compact ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${info.name}. Go to another room`}
            onPress={() => setSwitching(true)}
            style={styles.compactName}>
            <ThemedText type="smallBold" numberOfLines={1} style={{ color: theme.tint }}>
              {info.name} ⌄
            </ThemedText>
          </Pressable>
        ) : null}
        <RoomSwitcher visible={switching} current={at.room} onClose={() => setSwitching(false)} />
        {/* Every room has the bar, so it sits in the same place everywhere; a room with one screen shows just that. */}
        <View accessibilityRole="tablist" style={styles.tabs}>
          {info.tabs.map((tab) => {
            const selected = tab.href === at.tab.href;
            return (
              <Pressable
                key={tab.href}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                onPress={() => (selected ? undefined : router.navigate(tab.href))}
                style={[styles.tab, { borderBottomColor: selected ? theme.tint : 'transparent' }]}>
                <ThemedText type={selected ? 'smallBold' : 'small'} style={{ color: selected ? theme.tint : theme.textSecondary }}>
                  {tab.label}
                </ThemedText>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

/**
 * The title of a screen further into a room, such as a list or a recipe: the room's name small, in its colour,
 * over the screen's own title, so the house stays readable everywhere.
 */
export function RoomTitle({ room, children }: { room: RoomId; children: ReactNode }) {
  const { theme } = useAppearance();
  const lit = roomPalette(theme, useScheme(), room);
  return (
    <View
      style={styles.title}
      accessible
      accessibilityRole="header"
      accessibilityLabel={`${children}, in the ${ROOMS[room].name.toLowerCase()}`}>
      <Text numberOfLines={1} style={[styles.titleRoom, { color: lit.tint }]}>
        {ROOMS[room].name}
      </Text>
      <Text numberOfLines={1} style={[styles.titleText, { color: lit.text }]}>
        {children}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  intro: { gap: Spacing.three },
  nameButton: { alignSelf: 'flex-start' },
  pressed: { opacity: 0.7 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  name: { fontSize: 28, lineHeight: 34 },
  chevron: { fontSize: 22, lineHeight: 26, marginTop: -6 },
  scene: { width: '100%', aspectRatio: SCENE_ASPECT, borderRadius: Spacing.three, overflow: 'hidden' },
  bar: { width: '100%', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth },
  barInner: {
    width: '100%',
    maxWidth: MaxContentWidth,
    paddingHorizontal: Spacing.three,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.four,
    minHeight: 44,
  },
  compactName: { flexShrink: 1, minHeight: 44, justifyContent: 'center' },
  tabs: { flexDirection: 'row', gap: Spacing.four },
  // 44 points tall, so the tabs are easy to hit.
  tab: { minHeight: 44, justifyContent: 'center', borderBottomWidth: 3, marginBottom: -StyleSheet.hairlineWidth },
  title: { alignItems: Platform.OS === 'ios' ? 'center' : 'flex-start' },
  titleRoom: { fontSize: 11, lineHeight: 14, fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase' },
  titleText: { fontSize: 17, lineHeight: 22, fontWeight: '600' },
});
