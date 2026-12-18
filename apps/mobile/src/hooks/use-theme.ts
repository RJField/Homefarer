/**
 * Learn more about light and dark modes:
 * https://docs.expo.dev/guides/color-schemes/
 */

import { usePathname } from 'expo-router';
import { useMemo } from 'react';

import { Themes, type Palette, type Room } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useAppearance } from '@/lib/appearance';
import { roomFor } from '@/lib/rooms';

/** Light or dark, after the person's choice in Appearance: their device's setting unless they picked one. */
export function useScheme(): 'light' | 'dark' {
  const device = useColorScheme();
  const { mode } = useAppearance();
  if (mode !== 'system') return mode;
  return device === 'dark' ? 'dark' : 'light';
}

/** The room of the screen that's open: the kitchen on the week plan, the pantry on a list, and so on. */
export function useRoom(): Room {
  return roomFor(usePathname());
}

/** Each room's colour in the person's theme and mode, with the house in the theme's own tint. */
export function useRoomColors(): Record<Room, string> {
  const { theme } = useAppearance();
  const scheme = useScheme();
  return useMemo(() => {
    const { onRoom: _, ...rooms } = Themes[theme].rooms[scheme];
    return { house: Themes[theme][scheme].tint, ...rooms };
  }, [theme, scheme]);
}

/**
 * The colours of the theme the person picked, in the current mode. Inside a room, the room's colour takes the
 * place of the tint, so buttons, links and selected tabs there all share it.
 */
export function useTheme(): Palette {
  const { theme } = useAppearance();
  const scheme = useScheme();
  const room = useRoom();
  return useMemo(() => {
    const palette = Themes[theme][scheme];
    if (room === 'house') return palette;
    const rooms = Themes[theme].rooms[scheme];
    return { ...palette, tint: rooms[room], onTint: rooms.onRoom };
  }, [theme, scheme, room]);
}
