import type { Href } from 'expo-router';

import type { Room } from '@/constants/theme';

/** Paths that sit under a prefix, the prefix itself included. */
export const under = (path: string, ...prefixes: string[]) => prefixes.some((p) => path === p || path.startsWith(`${p}/`));

export type RoomTab = { href: Href & string; label: string };

export type RoomInfo = {
  name: string;
  /** What the room is for, in a few words, under its name. */
  pillar: string;
  /** The room's full screens, in the order of its tabs. The first is where the room opens. */
  tabs: RoomTab[];
  /** Every path inside the room, its tabs' own screens included. */
  paths: string[];
};

/**
 * The app as a house. Home is the house itself; each pillar is a room with its own colour, scene and screens.
 * A screen belongs to the room it opens from, so the colour on screen always matches the lit room in the dock.
 */
export const ROOMS: Record<Exclude<Room, 'house'>, RoomInfo> = {
  kitchen: {
    name: 'Kitchen',
    pillar: 'Meals and recipes',
    tabs: [
      { href: '/plan', label: 'Week plan' },
      { href: '/recipes', label: 'Recipes' },
    ],
    paths: ['/plan', '/events', '/recipes'],
  },
  pantry: {
    name: 'Pantry',
    pillar: 'Lists and shopping',
    tabs: [{ href: '/lists', label: 'Lists' }],
    paths: ['/lists', '/shop'],
  },
  utility: {
    name: 'Utility room',
    pillar: 'Chores around the home',
    tabs: [{ href: '/chores', label: 'Chores' }],
    paths: ['/chores'],
  },
  living: {
    name: 'Living room',
    pillar: 'Chats and your household',
    tabs: [
      { href: '/chats', label: 'Chats' },
      { href: '/household', label: 'Household' },
    ],
    paths: ['/chats', '/checkin', '/household'],
  },
};

export const ROOM_ORDER = ['kitchen', 'pantry', 'utility', 'living'] as const;

/** The room a path belongs to. Home, your avatar and your own settings are the house itself. */
export function roomFor(path: string): Room {
  for (const room of ROOM_ORDER) if (under(path, ...ROOMS[room].paths)) return room;
  return 'house';
}

/** The room whose tab screen this exactly is, if any: those screens open with the room's header. */
export function roomTabAt(path: string): { room: Exclude<Room, 'house'>; tab: RoomTab } | null {
  for (const room of ROOM_ORDER) {
    const tab = ROOMS[room].tabs.find((t) => t.href === path);
    if (tab) return { room, tab };
  }
  return null;
}

// The tab each room was last left on while the app is open, so going back to a room returns there.
const lastTab = new Map<Room, Href>();

export function rememberTab(path: string) {
  const at = roomTabAt(path);
  if (at) lastTab.set(at.room, at.tab.href);
}

/** Where a room opens: the tab it was left on, or its first. */
export function roomHref(room: Room): Href {
  if (room === 'house') return '/';
  return lastTab.get(room) ?? ROOMS[room].tabs[0].href;
}
