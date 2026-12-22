import { describe, expect, it } from 'vitest';
import type { ItemSource, ListItem, SwapEffect } from '../src/lib/api';
import { neededFor, oneRowEach, recipeLines } from '../src/lib/list-groups';
import { effectLabel, effectLines, lastHad } from '../src/lib/swaps';

const g = (text: string, quantity: number | null = null, unit: string | null = null) => ({ text, quantity, unit });
const effect = (e: Partial<SwapEffect>): SwapEffect => ({ adds: [], drops: [], changes: [], usesBought: [], ...e });

describe('what a swap does to the shop', () => {
  it('says it in a couple of words', () => {
    expect(effectLabel(effect({}))).toBe('Same shop');
    expect(effectLabel(effect({ changes: ['onion'] }))).toBe('New amounts');
    expect(effectLabel(effect({ adds: [g('leek')] }))).toBe('Adds 1 item');
    expect(effectLabel(effect({ drops: [g('leek'), g('bread')] }))).toBe('Drops 2 items');
    expect(effectLabel(effect({ adds: [g('leek')], drops: [g('bread'), g('ham')] }))).toBe('Adds 1, drops 2');
  });

  it('and in full', () => {
    expect(effectLines(effect({ adds: [g('spinach', 200, 'g'), g('salt')], usesBought: ['onion'] }))).toEqual([
      { label: 'Goes on the list', text: 'spinach 200 g, salt' },
      { label: 'Uses what you bought', text: 'onion' },
    ]);
    expect(effectLines(effect({}))).toHaveLength(1);
  });

  it('counts how long since the last one from the day of the meal', () => {
    const had = (lastDay: string | null, nextDay: string | null = null) => lastHad({ lastDay, nextDay }, '2027-01-28');
    expect(had(null)).toBe('not had lately');
    expect(had('2027-01-28')).toBe('also planned that day');
    expect(had('2027-01-27')).toBe('1 day since the last one');
    expect(had('2027-01-07')).toBe('3 weeks since the last one');
    expect(had('2026-10-25')).toBe('3 months since the last one');
    expect(had('2027-01-07', '2027-01-30')).toMatch(/^also planned /);
  });
});

describe('one row per thing to buy', () => {
  const src = (label: string | null, quantity: number | null, unit: string | null, source: ItemSource['source'] = 'meal_plan'): ItemSource => ({
    source, label, recipeId: label, day: null, slot: null, quantity, unit, addedBy: 'me', addedByName: 'Robin',
  });
  const item = (id: string, text: string, quantity: number | null, unit: string | null, sources: ItemSource[]): ListItem => ({
    id, text, quantity, unit, checked: false, addedBy: 'me', sources,
  });

  it('puts what each recipe needs under it', () => {
    expect(neededFor([item('1', 'onions', 5, 'piece', [src('Curry', 2, 'piece'), src('Soup', 1, 'piece'), src('Curry', 2, 'piece')])])).toBe('Curry 4 · Soup 1');
    // One recipe: the amount is already on the row.
    expect(neededFor([item('1', 'limes', 3, 'piece', [src('Tacos', 3, 'piece')])])).toBe('Tacos');
    expect(neededFor([item('1', 'limes', 4, 'piece', [src('Tacos', 3, 'piece'), src(null, 1, 'piece', 'manual')])])).toBe('Tacos 3 · Typed in 1');
    // Nothing to say about a line no recipe put there.
    expect(neededFor([item('1', 'soap', null, null, [src(null, null, null, 'manual')])])).toBe('');
  });

  it('shares a row between amounts that don’t add up, and leaves other names alone', () => {
    const items = [
      item('1', 'onion', 2, 'piece', [src('Curry', 2, 'piece')]),
      item('2', 'red onion', 1, 'piece', [src('Soup', 1, 'piece')]),
      item('3', 'Onions', 300, 'g', [src('Tart', 300, 'g')]),
    ];
    const rows = oneRowEach(items);
    expect(rows.map((r) => [r.item.id, r.amount, r.detail])).toEqual([
      ['1', '2 + 300 g', 'Curry 2 · Tart 300 g'],
      ['2', '1', 'Soup'],
    ]);
    expect(rows[0]!.also!.map((i) => i.id)).toEqual(['3']);
    expect(recipeLines(items)).toBe(3);
  });
});
