import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { SceneFade, useSceneHeight } from '@/components/room-backdrop';
import { RoomSwitcher } from '@/components/room-switcher';
import { RoomScene } from '@/components/room-scene';
import { ThemedText } from '@/components/themed-text';
import { MaxContentWidth, roomPalette, Spacing, type RoomId } from '@/constants/theme';
import { useRoomTab, useScheme, useTheme } from '@/hooks/use-theme';
import { useAppearance } from '@/lib/appearance';
import { ROOMS } from '@/lib/rooms';

/** The scenes are painted three times as wide as they are tall, with the figures in the middle third. */
export const SCENE_ASPECT = 3;

/**
 * The top of a room's own screens: its scene in the person's theme, edge to edge with no frame and fading into the
 * page, then its name and what it's for. It scrolls away with the page; the room's tabs below it stay (see `RoomTabs`).
 * `contentStyle` lines the name up with the page's content.
 */
export function RoomIntro({ contentStyle }: { contentStyle?: StyleProp<ViewStyle> }) {
  const at = useRoomTab();
  const theme = useTheme();
  const [switching, setSwitching] = useState(false);
  const sceneHeight = useSceneHeight(SCENE_ASPECT);
  if (!at) return null;
  const info = ROOMS[at.room];

  return (
    <View>
      <View style={{ height: sceneHeight }}>
        <RoomScene room={at.room} style={StyleSheet.absoluteFill} />
        <SceneFade room={at.room} />
      </View>
    <View style={[styles.intro, contentStyle]}>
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
    </View>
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
    // Over the room's wall the bar is see-through; once it's pinned, it takes the page's colour.
    <View style={[styles.bar, compact ? { backgroundColor: theme.background, borderBottomColor: theme.border } : styles.barOpen]}>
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
        {/* Open over the wall, a faint line inset to the content's edges closes the tabs off from what's below. */}
        <View
          accessibilityRole="tablist"
          style={[styles.tabs, compact ? null : [styles.tabsOpen, { borderBottomColor: `${theme.text}1F` }]]}>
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
export function RoomTitle({ room, subtitle, children }: { room: RoomId; subtitle?: string; children: ReactNode }) {
  const { theme } = useAppearance();
  const lit = roomPalette(theme, useScheme(), room);
  return (
    <View
      style={styles.title}
      accessible
      accessibilityRole="header"
      accessibilityLabel={`${children}${subtitle ? `, ${subtitle}` : ''}, in the ${ROOMS[room].name.toLowerCase()}`}>
      <Text numberOfLines={1} style={[styles.titleRoom, { color: lit.tint }]}>
        {ROOMS[room].name}
      </Text>
      <Text numberOfLines={1} style={[styles.titleText, { color: lit.text }]}>
        {children}
      </Text>
      {subtitle ? (
        <Text numberOfLines={1} style={[styles.titleSub, { color: lit.textSecondary }]}>
          {subtitle}
        </Text>
      ) : null}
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
  bar: { width: '100%', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth },
  barOpen: { backgroundColor: 'transparent', borderBottomColor: 'transparent', marginBottom: Spacing.two },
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
  tabsOpen: { flex: 1, borderBottomWidth: 1 },
  // 44 points tall, so the tabs are easy to hit.
  tab: { minHeight: 44, justifyContent: 'center', borderBottomWidth: 3, marginBottom: -1 },
  title: { alignItems: Platform.OS === 'ios' ? 'center' : 'flex-start' },
  titleRoom: { fontSize: 11, lineHeight: 14, fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase' },
  titleText: { fontSize: 17, lineHeight: 22, fontWeight: '600' },
  titleSub: { fontSize: 12.5, lineHeight: 16, fontWeight: '500' },
});
