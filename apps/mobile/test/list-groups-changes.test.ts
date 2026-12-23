import { describe, expect, it } from 'vitest';

import type { ListItem } from '../src/lib/api';
import { changedBy, groupList } from '../src/lib/list-groups';

const item = (i: Partial<ListItem> & { text: string }): ListItem => ({ id: i.text, quantity: 1, unit: 'piece', checked: false, addedBy: null, ...i });

describe('lines someone changed', () => {
  it('says by how much, in units that read well', () => {
    expect(changedBy([item({ text: 'chicken', adjustQuantity: 0.4, adjustUnit: 'kg' })])).toBe('+400 g by hand');
    expect(changedBy([item({ text: 'rice', adjustQuantity: -200, adjustUnit: 'g' }), item({ text: 'x', adjustQuantity: null })])).toBe('−200 g by hand');
  });

  it("goes by the household's aisle before the built-in one", () => {
    const groups = groupList([item({ text: 'milk' }), item({ text: 'tofu', aisle: 'Dairy and eggs' })], 'aisle', null, false);
    expect(groups.map((g) => [g.title, g.rows.length])).toEqual([['Dairy and eggs', 2]]);
  });
});
