import { Image } from 'expo-image';
import { router, usePathname } from 'expo-router';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ROOM_SCENES } from '@/constants/room-scenes';
import { Spacing } from '@/constants/theme';
import { useScheme, useTheme } from '@/hooks/use-theme';
import { useAppearance } from '@/lib/appearance';
import { ROOMS, roomTabAt } from '@/lib/rooms';

/**
 * The top of a room's screens: its name, its scene in the person's theme, and tabs for the room's full screens.
 * Every room has it in the same place, so the way around stays the same wherever you are.
 */
export function RoomHeader() {
  const path = usePathname();
  const at = roomTabAt(path);
  const theme = useTheme();
  const scheme = useScheme();
  const { theme: themeName } = useAppearance();
  const { width } = useWindowDimensions();
  if (!at) return null;
  const info = ROOMS[at.room];

  return (
    <View style={styles.header}>
      <View>
        <ThemedText type="subtitle" accessibilityRole="header" style={styles.name}>
          {info.name}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {info.pillar}
        </ThemedText>
      </View>
      <Image
        source={ROOM_SCENES[themeName][scheme][at.room]}
        contentFit="cover"
        contentPosition="center"
        accessible={false}
        style={[styles.scene, { height: width >= 768 ? 168 : 132, backgroundColor: theme.backgroundElement }]}
      />
      {info.tabs.length > 1 ? (
        <View accessibilityRole="tablist" style={[styles.tabs, { borderBottomColor: theme.border }]}>
          {info.tabs.map((tab) => {
            const selected = tab.href === at.tab.href;
            return (
              <Pressable
                key={tab.href}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                onPress={() => (selected ? undefined : router.navigate(tab.href))}
                style={[styles.tab, { borderBottomColor: selected ? theme.tint : 'transparent' }]}>
                <ThemedText type="smallBold" style={{ color: selected ? theme.tint : theme.textSecondary }}>
                  {tab.label}
                </ThemedText>
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { gap: Spacing.three },
  name: { fontSize: 28, lineHeight: 34 },
  scene: { width: '100%', borderRadius: Spacing.three, overflow: 'hidden' },
  tabs: { flexDirection: 'row', gap: Spacing.four, borderBottomWidth: StyleSheet.hairlineWidth },
  tab: { paddingVertical: Spacing.two, borderBottomWidth: 3, marginBottom: -StyleSheet.hairlineWidth },
});
