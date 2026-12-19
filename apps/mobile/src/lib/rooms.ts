import type { Href } from 'expo-router';

import type { Room, RoomId } from '@/constants/theme';

/** Paths that sit under a prefix, the prefix itself included. */
export const under = (path: string, ...prefixes: string[]) => prefixes.some((p) => path === p || path.startsWith(`${p}/`));

export type RoomTab = { href: Href & string; label: string };

export type RoomInfo = {
  /** The room's name, the same in the dock and at the top of its screens. */
  name: string;
  /** What the room is for, in a few words, under its name. */
  pillar: string;
  /** The room's full screens, in the order of its tabs. The first is where the room opens. */
  tabs: RoomTab[];
};

/**
 * The app as a house. Home is the house itself; each pillar is a room with its own colour, scene and screens.
 */
export const ROOMS: Record<RoomId, RoomInfo> = {
  kitchen: {
    name: 'Kitchen',
    pillar: "Tonight and the week's meals",
    tabs: [
      { href: '/plan', label: 'Weekly menu' },
      { href: '/meal-settings', label: 'Meal settings' },
    ],
  },
  pantry: {
    name: 'Pantry',
    pillar: 'Lists, shopping and recipes',
    tabs: [
      { href: '/lists', label: 'Lists' },
      { href: '/recipes', label: 'Recipes' },
      { href: '/staples', label: 'Staples' },
    ],
  },
  utility: {
    name: 'Utility room',
    pillar: 'Chores around the home',
    tabs: [{ href: '/chores', label: 'Chores' }],
  },
  living: {
    name: 'Living room',
    pillar: 'Chats, family events and your household',
    tabs: [
      { href: '/chats', label: 'Chats' },
      { href: '/events', label: 'Events' },
      { href: '/household', label: 'Household' },
      { href: '/insights', label: 'Insights' },
    ],
  },
};

export const ROOM_ORDER: readonly RoomId[] = ['kitchen', 'pantry', 'utility', 'living'];

/**
 * Which room each screen lives in, by the first part of its route: `lists/[id]` and `/lists/abc` are both the pantry.
 * This is the one place that says so. Anything not listed (Home, your avatar, your dietary needs) is the house itself.
 */
const ROOM_OF: Record<string, RoomId> = {
  plan: 'kitchen',
  // Cook mode: out of the pantry with the recipe and into the kitchen.
  cook: 'kitchen',
  'meal-settings': 'kitchen',
  lists: 'pantry',
  recipes: 'pantry',
  shop: 'pantry',
  staples: 'pantry',
  chores: 'utility',
  chats: 'living',
  events: 'living',
  checkin: 'living',
  household: 'living',
  insights: 'living',
  visitors: 'living',
};

/** The room of a route name (`lists/[id]`) or a path (`/lists/abc`). */
export function roomFor(route: string): Room {
  const first = route.replace(/^\//, '').split('/')[0];
  return ROOM_OF[first] ?? 'house';
}

/** The room tab whose screen this exactly is, if any: those screens open with the room's header. */
export function roomTabAt(route: string): { room: RoomId; tab: RoomTab } | null {
  const path = route.startsWith('/') ? route : `/${route}`;
  for (const room of ROOM_ORDER) {
    const tab = ROOMS[room].tabs.find((t) => t.href === path);
    if (tab) return { room, tab };
  }
  return null;
}

/** Every room tab's path, for the dock to tell a room's own screen from a screen further in. */
export const ROOM_TAB_PATHS: ReadonlySet<string> = new Set(ROOM_ORDER.flatMap((r) => ROOMS[r].tabs.map((t) => t.href)));

// The tab each room was last left on while the app is open, so going back to a room returns there.
const lastTab = new Map<RoomId, Href>();

export function rememberTab(path: string) {
  const at = roomTabAt(path);
  if (at) lastTab.set(at.room, at.tab.href);
}

/** Where a room opens: the tab it was left on, or its first. */
export function roomHref(room: Room): Href {
  if (room === 'house') return '/';
  return lastTab.get(room) ?? ROOMS[room].tabs[0].href;
}
