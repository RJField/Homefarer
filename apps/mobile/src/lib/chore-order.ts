import type { ChoreDay } from './api';

/**
 * Open chores first and crossed-out ones after, so what is left to do stays at
 * the top of a day. Keeps the server's order (by time) within each group.
 */
export function doneLast<T extends Pick<ChoreDay, 'status'>>(days: T[]): T[] {
  return [
    ...days.filter((d) => d.status !== 'done'),
    ...days.filter((d) => d.status === 'done'),
  ];
}
