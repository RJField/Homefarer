import { useQuery } from '@tanstack/react-query';
import { router, usePathname, type Href } from 'expo-router';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { roomPalette, type Room } from '@/constants/theme';
import { useScheme, useTheme } from '@/hooks/use-theme';
import { api } from '@/lib/api';
import { useAppearance } from '@/lib/appearance';
import { useSignedIn } from '@/lib/session';
import { keys } from '@/lib/queries';
import { ROOM_TAB_PATHS, ROOMS, rememberTab, roomFor, roomHref, under } from '@/lib/rooms';

type Dock = {
  room: Room;
  label: string;
  icon: SymbolViewProps['name'];
};

/**
 * Home, then the four rooms, always in this order and place. Each icon is a thing you'd find in that room:
 * the pot in the kitchen, the basket in the pantry, the washer in the utility room, the sofa in the living room.
 */
const DOCK: Dock[] = [
  { room: 'house', label: 'Home', icon: { ios: 'house', android: 'home', web: 'home' } },
  { room: 'kitchen', label: ROOMS.kitchen.name, icon: { ios: 'frying.pan', android: 'skillet', web: 'skillet' } },
  { room: 'pantry', label: ROOMS.pantry.name, icon: { ios: 'basket', android: 'shopping_basket', web: 'shopping_basket' } },
  { room: 'utility', label: ROOMS.utility.name, icon: { ios: 'washer', android: 'local_laundry_service', web: 'local_laundry_service' } },
  { room: 'living', label: ROOMS.living.name, icon: { ios: 'sofa', android: 'weekend', web: 'weekend' } },
];

/** Screens for people outside the app, or not signed in yet: no menu there. */
export const WITHOUT_TAB_BAR = ['/sign-in', '/reset-password', '/invite', '/welcome', '/s'];

/**
 * The dock: the way between Home and the rooms. It sits under every screen, not only the rooms' own,
 * so it stays in place when a list, recipe or chat is open. A room opens on the screen it was left on.
 */
export function AppTabBar() {
  const theme = useTheme();
  const { theme: themeName } = useAppearance();
  const scheme = useScheme();
  const path = usePathname();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const keyboard = useKeyboardShown();
  const { signedIn } = useSignedIn();
  const chats = useQuery({ queryKey: keys.chats, queryFn: api.chats, enabled: signedIn });
  const unread = (chats.data ?? []).reduce((n, c) => n + c.unread, 0);
  const here = roomFor(path);

  useEffect(() => rememberTab(path), [path]);

  if (keyboard || under(path, ...WITHOUT_TAB_BAR)) return null;

  // Beside the icon on wide screens, under it on phones, as the tab bar did before.
  const wide = width >= 768;

  return (
    <View
      accessibilityRole="tablist"
      style={[
        styles.bar,
        { backgroundColor: theme.backgroundElement, borderTopColor: theme.border, paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right },
        WEB_HOME_BAR,
      ]}>
      {DOCK.map((item) => {
        const active = item.room === here;
        // Each room lights in its own colour and soft wash, the same light as the screens behind it.
        const lit = roomPalette(themeName, scheme, item.room);
        const color = active ? lit.tint : theme.textSecondary;
        const badge = item.room === 'living' && unread > 0;
        return (
          <Pressable
            key={item.room}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={badge ? `${item.label}, ${unread} unread` : item.label}
            onPress={() => open(roomHref(item.room), path)}
            style={[styles.tab, wide && styles.tabWide]}>
            <View style={[styles.icon, active && { backgroundColor: lit.backgroundSelected }]}>
              <SymbolView name={item.icon} tintColor={color} size={22} />
              {badge ? (
                <View style={[styles.badge, { backgroundColor: theme.accent }]} accessibilityLabel={`${unread} unread`}>
                  <Text style={[styles.badgeText, { color: theme.onAccent }]}>{unread > 99 ? '99+' : unread}</Text>
                </View>
              ) : null}
            </View>
            <Text numberOfLines={1} style={[styles.label, wide && styles.labelWide, { color }, active && styles.labelActive]}>
              {item.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function open(href: Href, path: string) {
  // On a tab screen, just switch tabs. Further in, close what's open and land on the tab.
  if (path === '/' || ROOM_TAB_PATHS.has(path)) router.navigate(href);
  else router.dismissTo(href);
}

/** On phones the keyboard covers the bottom of the screen: give the space to what's being typed. */
export function useKeyboardShown() {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => setShown(true));
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setShown(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return shown;
}

/**
 * On the web the safe area isn't reported to the app, so ask the browser directly. On an iPhone the dock then reaches
 * down under the rounded corners and home bar, with its buttons above them. Elsewhere this is 0.
 */
const WEB_HOME_BAR =
  Platform.OS === 'web' ? ({ paddingBottom: 'env(safe-area-inset-bottom, 0px)' } as unknown as ViewStyle) : null;

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingTop: 6,
    paddingBottom: 4,
    minHeight: 49,
  },
  tabWide: {
    flexDirection: 'row',
    gap: 8,
  },
  icon: {
    paddingHorizontal: 14,
    paddingVertical: 3,
    borderRadius: 999,
  },
  badge: {
    position: 'absolute',
    top: -6,
    right: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  label: {
    fontSize: 10,
    fontWeight: '500',
  },
  labelActive: {
    fontWeight: '700',
  },
  labelWide: {
    fontSize: 13,
  },
});
