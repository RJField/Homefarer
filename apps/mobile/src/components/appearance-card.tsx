import { ROOM_STYLE_LABELS, type RoomStyleChoice } from '@homefarer/shared';
import { Pressable, StyleSheet, Switch, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Card, Chip } from '@/components/ui';
import { Spacing, Themes, type ThemeName } from '@/constants/theme';
import { useScheme, useTheme } from '@/hooks/use-theme';
import { useAppearance, type Mode } from '@/lib/appearance';

const MODES: { mode: Mode; label: string }[] = [
  { mode: 'system', label: 'Match device' },
  { mode: 'light', label: 'Light' },
  { mode: 'dark', label: 'Dark' },
];

/** Pick the app's colour theme, and light or dark mode. Saved on this device. */
export function AppearanceCard() {
  const appearance = useAppearance();
  const scheme = useScheme();
  const theme = useTheme();

  return (
    <Card>
      <ThemedText type="smallBold">Appearance</ThemedText>
      <View accessibilityRole="radiogroup" accessibilityLabel="Colour theme" style={styles.themes}>
        {(Object.keys(Themes) as ThemeName[]).map((name) => {
          const option = Themes[name];
          const colors = option[scheme];
          const rooms = option.rooms[scheme];
          const selected = appearance.theme === name;
          return (
            <Pressable
              key={name}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={`${option.name}. ${option.description}`}
              onPress={() => appearance.setTheme(name)}
              style={({ pressed }) => [
                styles.theme,
                {
                  borderColor: selected ? theme.tint : theme.border,
                  borderWidth: selected ? 2 : StyleSheet.hairlineWidth,
                  opacity: pressed ? 0.8 : 1,
                },
              ]}>
              <View style={[styles.swatches, { backgroundColor: colors.background, borderColor: theme.border }]}>
                {/* The house, then the kitchen, pantry, utility room and living room. */}
                {(
                  [
                    ['house', colors.tint],
                    ['kitchen', rooms.kitchen],
                    ['pantry', rooms.pantry],
                    ['utility', rooms.utility],
                    ['living', rooms.living],
                  ] as const
                ).map(([room, c]) => (
                  <View key={room} style={[styles.swatch, { backgroundColor: c }]} />
                ))}
              </View>
              <View style={styles.flex}>
                <ThemedText type="smallBold">{option.name}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {option.description}
                </ThemedText>
              </View>
            </Pressable>
          );
        })}
      </View>
      <View accessibilityRole="radiogroup" accessibilityLabel="Light or dark" style={styles.modes}>
        {MODES.map(({ mode, label }) => (
          <Chip key={mode} label={label} selected={appearance.mode === mode} onPress={() => appearance.setMode(mode)} />
        ))}
      </View>
      <ThemedText type="smallBold">Rooms</ThemedText>
      <View accessibilityRole="radiogroup" accessibilityLabel="How the rooms are furnished" style={styles.modes}>
        {(Object.keys(ROOM_STYLE_LABELS) as RoomStyleChoice[]).map((style) => (
          <Chip
            key={style}
            label={ROOM_STYLE_LABELS[style].name}
            selected={appearance.roomStyle === style}
            onPress={() => appearance.setRoomStyle(style)}
          />
        ))}
      </View>
      <ThemedText type="small" themeColor="textSecondary">
        {ROOM_STYLE_LABELS[appearance.roomStyle].description}
      </ThemedText>
      <View style={styles.row}>
        <View style={styles.flex}>
          <ThemedText type="small">Seasonal touches</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Lights in December, blossom in spring, leaves in autumn
          </ThemedText>
        </View>
        <Switch
          accessibilityLabel="Seasonal touches"
          value={appearance.seasonal}
          onValueChange={appearance.setSeasonal}
          trackColor={{ true: theme.tint }}
        />
      </View>
      <ThemedText type="small" themeColor="textSecondary">
        Saved on this device only, so everyone in the household can pick their own.
      </ThemedText>
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  themes: { gap: Spacing.two },
  theme: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    minHeight: 56,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: Spacing.three,
  },
  swatches: {
    flexDirection: 'row',
    gap: Spacing.one,
    padding: Spacing.one + 2,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  swatch: { width: 16, height: 16, borderRadius: 8 },
  modes: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
});
