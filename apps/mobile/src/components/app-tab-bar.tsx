import { useQuery } from '@tanstack/react-query';
import { router, usePathname, type Href } from 'expo-router';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useRoomColors, useTheme } from '@/hooks/use-theme';
import { api } from '@/lib/api';
import { authClient } from '@/lib/auth';
import { keys } from '@/lib/queries';
import { roomFor, under } from '@/lib/rooms';

export { under };

type Tab = {
  href: Href;
  label: string;
  icon: SymbolViewProps['name'];
  /** Whether a path belongs to this tab, so it stays lit on that tab's own screens too. */
  owns: (path: string) => boolean;
};

const TABS: Tab[] = [
  {
    href: '/',
    label: 'Home',
    icon: { ios: 'house', android: 'home', web: 'home' },
    owns: (p) => p === '/',
  },
  {
    href: '/lists',
    label: 'Lists',
    icon: { ios: 'checklist', android: 'checklist', web: 'checklist' },
    owns: (p) => under(p, '/lists', '/shop'),
  },
  {
    href: '/plan',
    label: 'Plan',
    icon: { ios: 'calendar', android: 'calendar_month', web: 'calendar_month' },
    owns: (p) => under(p, '/plan', '/events'),
  },
  {
    href: '/recipes',
    label: 'Recipes',
    icon: { ios: 'book', android: 'menu_book', web: 'menu_book' },
    owns: (p) => under(p, '/recipes'),
  },
  {
    href: '/chores',
    label: 'Chores',
    icon: { ios: 'sparkles', android: 'cleaning_services', web: 'cleaning_services' },
    owns: (p) => under(p, '/chores'),
  },
  {
    href: '/chats',
    label: 'Chats',
    icon: { ios: 'bubble.left.and.bubble.right', android: 'forum', web: 'forum' },
    owns: (p) => under(p, '/chats', '/checkin'),
  },
];

/** Screens for people outside the app, or not signed in yet: no menu there. */
export const WITHOUT_TAB_BAR = ['/sign-in', '/reset-password', '/invite', '/s'];

// Household is a tab screen too, opened from your avatar on Home, but has no button here.
const TAB_PATHS = new Set(['/', '/lists', '/plan', '/recipes', '/chores', '/chats', '/household']);

/**
 * The app's main menu. It sits under every screen, not only the six tab
 * screens, so it stays in place when a list, recipe or chat is open.
 * Household and your own settings open from your avatar on Home.
 */
export function AppTabBar() {
  const theme = useTheme();
  const rooms = useRoomColors();
  const path = usePathname();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const keyboard = useKeyboardShown();
  const signedIn = Boolean(authClient.useSession().data);
  const chats = useQuery({ queryKey: keys.chats, queryFn: api.chats, enabled: signedIn });
  const unread = (chats.data ?? []).reduce((n, c) => n + c.unread, 0);

  if (keyboard || under(path, ...WITHOUT_TAB_BAR)) return null;

  // Beside the icon on wide screens, under it on phones, as the tab bar did before.
  const wide = width >= 768;

  return (
    <View
      accessibilityRole="tablist"
      style={[
        styles.bar,
        { backgroundColor: theme.backgroundElement, borderTopColor: theme.border, paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right },
      ]}>
      {TABS.map((tab) => {
        const active = tab.owns(path);
        // Each button lights in its own room's colour, the same colour as the screens behind it.
        const color = active ? rooms[roomFor(String(tab.href))] : theme.textSecondary;
        return (
          <Pressable
            key={tab.label}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={tab.href === '/chats' && unread > 0 ? `${tab.label}, ${unread} unread` : tab.label}
            onPress={() => open(tab.href, path)}
            style={[styles.tab, wide && styles.tabWide]}>
            <View>
              <SymbolView name={tab.icon} tintColor={color} size={24} />
              {tab.href === '/chats' && unread > 0 ? (
                <View style={[styles.badge, { backgroundColor: theme.accent }]} accessibilityLabel={`${unread} unread`}>
                  <Text style={[styles.badgeText, { color: theme.onTint }]}>{unread > 99 ? '99+' : unread}</Text>
                </View>
              ) : null}
            </View>
            <Text numberOfLines={1} style={[styles.label, wide && styles.labelWide, { color }]}>
              {tab.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function open(href: Href, path: string) {
  // On a tab screen, just switch tabs. Further in, close what's open and land on the tab.
  if (TAB_PATHS.has(path)) router.navigate(href);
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
  badge: {
    position: 'absolute',
    top: -4,
    right: -10,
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
  labelWide: {
    fontSize: 13,
  },
});
