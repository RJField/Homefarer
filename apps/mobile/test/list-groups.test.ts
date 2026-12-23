import { describe, expect, it } from 'vitest';
import type { ItemSource, ListItem } from '../src/lib/api';
import { groupList, lastTickedFirst, oneRowEach, totalOf } from '../src/lib/list-groups';

const ME = 'me';
const src = (s: Partial<ItemSource>): ItemSource => ({
  source: 'meal_plan',
  label: null,
  recipeId: null,
  day: null,
  slot: null,
  quantity: null,
  unit: null,
  addedBy: ME,
  addedByName: 'Robin Field',
  ...s,
});
const pap = (q: number | null, unit: string | null = null) =>
  src({ label: 'Papoutsakia', recipeId: 'pap', day: '2026-12-15', slot: 'dinner', quantity: q, unit });
const pasta = (q: number | null, unit: string | null = null) =>
  src({ label: 'Pasta e fagioli', recipeId: 'pas', day: '2026-12-19', slot: 'lunch', quantity: q, unit, addedBy: 'v', addedByName: 'Vanessa' });
const item = (id: string, text: string, quantity: number | null, unit: string | null, sources: ItemSource[]): ListItem => ({
  id,
  text,
  quantity,
  unit,
  checked: false,
  addedBy: sources[0]?.addedBy ?? null,
  sources,
});

const items = [
  item('1', 'yellow onion', 2, null, [pap(1), pasta(1)]),
  item('2', 'parmesan', 25, 'g', [pap(15, 'g'), pasta(10, 'g')]),
  item('3', 'black pepper', null, null, [pap(null), pasta(null)]),
  item('4', 'eggplant', 2, null, [pap(2)]),
  item('5', 'wet wipes', 1, 'pack', [src({ source: 'chat', label: 'Home', addedBy: 'v', addedByName: 'Vanessa', quantity: 1, unit: 'pack' })]),
  { ...item('6', 'garlic', null, null, []), addedBy: ME },
];

describe('grouping a list', () => {
  it('by aisle shows each item once, with its whole amount', () => {
    const groups = groupList(items, 'aisle', ME, false);
    const rows = groups.flatMap((g) => g.rows);
    expect(rows).toHaveLength(items.length);
    expect(rows.find((r) => r.item.id === '1')!.amount).toBe('2');
    expect(rows.find((r) => r.item.id === '2')!.amount).toBe('25 g');
    expect(groups[0]!.title).toBe('Fruit and veg');
  });

  it('by recipe lists an item under each meal with that meal’s share, meals by day, then asks', () => {
    const groups = groupList(items, 'recipe', ME, false);
    expect(groups.map((g) => g.title)).toEqual(['Papoutsakia', 'Pasta e fagioli', 'Asked for', 'Added']);
    const [p, f, ask] = groups;
    expect(p!.rows.map((r) => [r.item.text, r.amount])).toEqual([
      ['yellow onion', '1'],
      ['parmesan', '15 g'],
      ['black pepper', ''],
      ['eggplant', '2'],
    ]);
    expect(f!.rows.find((r) => r.item.id === '2')!.amount).toBe('10 g');
    expect(f!.detail).toContain('planned by Vanessa');
    expect(ask!.detail).toBe('Home');
    expect(ask!.rows[0]!.people).toEqual(['v']);
  });

  it('by person puts you first', () => {
    const groups = groupList(items, 'person', ME, false);
    expect(groups.map((g) => g.title)).toEqual(['You', 'Vanessa']);
    expect(groups[1]!.detail).toBe('1 recipe · 1 ask');
  });

  it('only mine keeps your own meals and asks', () => {
    const groups = groupList(items, 'recipe', ME, true);
    expect(groups.map((g) => g.title)).toEqual(['Papoutsakia', 'Added']);
    expect(groupList(items, 'aisle', ME, true).flatMap((g) => g.rows)).toHaveLength(5);
  });
});

describe('adding up amounts', () => {
  it('adds the same unit and converts metric', () => {
    expect(totalOf([pap(15, 'g'), pap(10, 'g')])).toBe('25 g');
    expect(totalOf([pap(500, 'g'), pap(1, 'kg')])).toBe('1½ kg');
    expect(totalOf([pap(1), pap(2)])).toBe('3');
  });

  it('gives up when one has no amount or the units don’t add', () => {
    expect(totalOf([pap(1), pap(null)])).toBe('');
    expect(totalOf([pap(1, 'g'), pap(1, 'ml')])).toBe('');
  });
});

describe('what is in the basket', () => {
  const ticked = (id: string, text: string, checkedAt: string | null): ListItem => ({ ...item(id, text, null, null, []), checked: true, checkedAt });

  it('shows the last thing ticked first, and leaves the list it was given alone', () => {
    const items = [
      ticked('1', 'leek', '2026-12-23T10:00:00.000Z'),
      ticked('2', 'bread', null),
      ticked('3', 'milk', '2026-12-23T10:02:00.000Z'),
      ticked('4', 'rice', '2026-12-23T10:01:00.000Z'),
    ];
    expect(oneRowEach(lastTickedFirst(items)).map((r) => r.item.text)).toEqual(['milk', 'rice', 'leek', 'bread']);
    expect(items.map((i) => i.id)).toEqual(['1', '2', '3', '4']);
  });
});
