/**
 * Learn more about light and dark modes:
 * https://docs.expo.dev/guides/color-schemes/
 */

import { createContext, createElement, useContext, useMemo, type ReactNode } from 'react';

import { roomPalette, Themes, type Palette, type Room } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useAppearance } from '@/lib/appearance';
import { roomFor, roomTabAt, type RoomTab } from '@/lib/rooms';
import type { RoomId } from '@/constants/theme';

/** Light or dark, after the person's choice in Appearance: their device's setting unless they picked one. */
export function useScheme(): 'light' | 'dark' {
  const { mode } = useAppearance();
  const device = useColorScheme();
  if (mode !== 'system') return mode;
  return device === 'dark' ? 'dark' : 'light';
}

type RoomPlace = { room: Room; tab: { room: RoomId; tab: RoomTab } | null };

const HOUSE: RoomPlace = { room: 'house', tab: null };
const RoomContext = createContext<RoomPlace>(HOUSE);

/**
 * Says which room a screen is in, from the screen's own route name, set once where the navigator draws the screen.
 * A screen keeps its room while another one is open on top of it, so nothing behind changes colour or re-renders
 * when you move around.
 */
export function RoomProvider({ route, children }: { route: string; children: ReactNode }) {
  const value = useMemo<RoomPlace>(() => {
    const room = roomFor(route);
    return room === 'house' ? HOUSE : { room, tab: roomTabAt(route) };
  }, [route]);
  return createElement(RoomContext.Provider, { value }, children);
}

/** The room of the screen this is drawn in: the kitchen on the week plan, the pantry on a list, and so on. */
export function useRoom(): Room {
  return useContext(RoomContext).room;
}

/** The room tab this screen is, if it's one of a room's own screens: those open with the room's header. */
export function useRoomTab() {
  return useContext(RoomContext).tab;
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
 * place of the tint and its soft wash the place of the selected background.
 */
export function useTheme(): Palette {
  const { theme } = useAppearance();
  return roomPalette(theme, useScheme(), useRoom());
}
