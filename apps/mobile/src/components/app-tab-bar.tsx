import { useQuery } from '@tanstack/react-query';
import { router, usePathname, type Href } from 'expo-router';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { useEffect, useState, type ReactNode } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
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

/** Screens for people outside the app, or not signed in yet, and cook mode (its own big buttons go there): no menu. */
export const WITHOUT_TAB_BAR = ['/sign-in', '/reset-password', '/invite', '/welcome', '/s', '/cook'];

/** An open chat runs full screen, its message box at the bottom where the menu would be, like any messenger. */
export function inChat(path: string): boolean {
  return /^\/chats\/(?!new$|archived$)[^/]+$/.test(path);
}

/**
 * The dock: the way between Home and the rooms. A glass capsule floating over the bottom of every screen, not only the
 * rooms' own, so it stays in place when a list, recipe or chat is open. Pages scroll on under it (see useDockSpace).
 * A room opens on the screen it was left on.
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

  if (keyboard || under(path, ...WITHOUT_TAB_BAR) || inChat(path)) return null;

  // Beside the icon on wide screens, under it on phones. On wide screens the bar only takes the width it needs.
  const wide = width >= 768;

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.spot,
        { paddingBottom: Math.max(insets.bottom - 12, 12), paddingLeft: insets.left + 12, paddingRight: insets.right + 12 },
        WEB_HOME_BAR,
      ]}>
      <Glass dark={scheme === 'dark'} surface={theme.backgroundElement} style={[styles.bar, wide && styles.barWide]}>
        <View accessibilityRole="tablist" style={styles.tabs}>
          {DOCK.map((item) => {
            const active = item.room === here;
            // The room you're in lights up as a solid pill in its own colour, the same light as the screens behind it.
            const lit = roomPalette(themeName, scheme, item.room);
            const color = active ? lit.onTint : theme.textSecondary;
            const badge = item.room === 'living' && unread > 0;
            return (
              <Pressable
                key={item.room}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                accessibilityLabel={badge ? `${item.label}, ${unread} unread` : item.label}
                onPress={() => open(roomHref(item.room), path)}
                style={({ pressed }) => [
                  styles.tab,
                  wide ? styles.tabWide : styles.tabNarrow,
                  active && { backgroundColor: lit.tint, boxShadow: `0 4px 14px ${lit.tint}70` },
                  pressed && !active && { backgroundColor: theme.backgroundSelected },
                ]}>
                <View>
                  <SymbolView name={item.icon} tintColor={color} size={22} />
                  {badge ? (
                    <View
                      style={[styles.badge, { backgroundColor: theme.accent, borderColor: active ? lit.tint : theme.backgroundElement }]}
                      accessibilityLabel={`${unread} unread`}>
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
      </Glass>
    </View>
  );
}

/**
 * The bar's frosted glass. Liquid Glass on iOS 26 and later; a blurred, see-through surface on the web; elsewhere
 * a nearly solid one, so the page under it never makes the labels hard to read.
 */
function Glass({ dark, surface, style, children }: { dark: boolean; surface: string; style: StyleProp<ViewStyle>; children: ReactNode }) {
  if (isLiquidGlassAvailable())
    return (
      <GlassView glassEffectStyle="regular" colorScheme={dark ? 'dark' : 'light'} style={style}>
        {children}
      </GlassView>
    );
  const web = Platform.OS === 'web';
  const edge = dark ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.7)';
  const frosted = {
    backgroundColor: `${surface}${web ? 'A6' : 'F0'}`,
    boxShadow: `inset 0 1px 0 ${edge}, 0 10px 30px rgba(0,0,0,${dark ? 0.45 : 0.16})`,
    borderColor: dark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)',
    ...(web ? ({ backdropFilter: 'blur(14px) saturate(180%)', WebkitBackdropFilter: 'blur(14px) saturate(180%)' } as object) : null),
  } as ViewStyle;
  return <View style={[style, styles.frosted, frosted]}>{children}</View>;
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
 * On the web the safe area isn't reported to the app, so ask the browser directly. On an iPhone the bar then floats
 * just above the home bar, tucked a little into its safe area like the system's own. Elsewhere it floats 12 above the edge.
 */
const WEB_HOME_BAR =
  Platform.OS === 'web'
    ? ({ paddingBottom: 'max(12px, calc(env(safe-area-inset-bottom, 0px) - 12px))' } as unknown as ViewStyle)
    : null;

const styles = StyleSheet.create({
  spot: {
    alignItems: 'stretch',
  },
  bar: {
    borderRadius: 32,
    padding: 5,
  },
  barWide: {
    alignSelf: 'center',
  },
  frosted: {
    borderWidth: StyleSheet.hairlineWidth,
  },
  tabs: {
    flexDirection: 'row',
  },
  tab: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    minHeight: 54,
    paddingHorizontal: 2,
    borderRadius: 27,
  },
  tabNarrow: {
    flex: 1,
  },
  tabWide: {
    flexDirection: 'row',
    // Room for the unread badge between the icon and the label.
    gap: 12,
    minHeight: 48,
    paddingHorizontal: 20,
    borderRadius: 24,
  },
  badge: {
    position: 'absolute',
    top: -7,
    right: -11,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    paddingHorizontal: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    fontSize: 10,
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
    fontSize: 14,
  },
});
