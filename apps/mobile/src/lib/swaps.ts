import { formatAmount } from '@homefarer/shared';

import type { Grocery, SwapEffect, SwapOption } from './api';
import { fromDay, shortDay } from './dates';

const items = (n: number) => `${n} ${n === 1 ? 'item' : 'items'}`;

/** What a swap does to the shop, in a couple of words: "Adds 2 items", "Drops 4 items", "Same shop". */
export function effectLabel(e: SwapEffect): string {
  if (e.adds.length && e.drops.length) return `Adds ${e.adds.length}, drops ${e.drops.length}`;
  if (e.adds.length) return `Adds ${items(e.adds.length)}`;
  if (e.drops.length) return `Drops ${items(e.drops.length)}`;
  return e.changes.length ? 'New amounts' : 'Same shop';
}

/** "onion 2" or "spinach 200 g". */
export function groceryLabel(g: Grocery): string {
  return [g.text, formatAmount(g.quantity, g.unit)].filter(Boolean).join(' ');
}

/** The same in full, a line for each thing that changes. */
export function effectLines(e: SwapEffect): { label: string; text: string }[] {
  const lines = [
    { label: 'Goes on the list', text: e.adds.map(groceryLabel).join(', ') },
    { label: 'Comes off', text: e.drops.map(groceryLabel).join(', ') },
    { label: 'Different amount', text: e.changes.join(', ') },
    { label: 'Uses what you bought', text: e.usesBought.join(', ') },
  ].filter((l) => l.text);
  return lines.length ? lines : [{ label: 'The list', text: 'stays as it is' }];
}

/** "today", "tomorrow" or "Thu 17". */
export const dayInSentence = (day: string) => shortDay(day).replace(/^To/, 'to');

/** How long since the household had it, seen from the day it's planned for: "3 weeks since the last one". */
export function lastHad(o: Pick<SwapOption, 'lastDay' | 'nextDay'>, mealDay: string): string {
  if (o.nextDay) return `also planned ${dayInSentence(o.nextDay)}`;
  if (!o.lastDay) return 'not had lately';
  const days = Math.round((fromDay(mealDay).getTime() - fromDay(o.lastDay).getTime()) / 86_400_000);
  if (days === 0) return 'also planned that day';
  if (days < 14) return `${days} ${days === 1 ? 'day' : 'days'} since the last one`;
  if (days < 60) return `${Math.floor(days / 7)} weeks since the last one`;
  return `${Math.floor(days / 30)} months since the last one`;
}
