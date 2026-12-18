import type { Room } from '@/constants/theme';

/** Paths that sit under a prefix, the prefix itself included. */
export const under = (path: string, ...prefixes: string[]) => prefixes.some((p) => path === p || path.startsWith(`${p}/`));

// Which room each part of the app sits in. A screen keeps the room of the menu button that leads to it, so the
// colour on screen always matches the lit button.
const ROOMS: [Exclude<Room, 'house'>, string[]][] = [
  ['kitchen', ['/plan', '/events', '/recipes']],
  ['pantry', ['/lists', '/shop']],
  ['utility', ['/chores']],
  ['living', ['/chats', '/checkin', '/household']],
];

/** The room a path belongs to. Home, your avatar and your own settings are the house itself. */
export function roomFor(path: string): Room {
  for (const [room, prefixes] of ROOMS) if (under(path, ...prefixes)) return room;
  return 'house';
}
