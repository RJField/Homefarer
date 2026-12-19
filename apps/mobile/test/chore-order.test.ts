import { describe, expect, it } from 'vitest';
import { doneLast } from '../src/lib/chore-order';

describe('doneLast', () => {
  it('moves done chores below open ones and keeps the order within each', () => {
    const days = [
      { id: 'bins', status: 'done' as const },
      { id: 'walk', status: 'open' as const },
      { id: 'flea', status: 'done' as const },
      { id: 'cook', status: 'started' as const },
      { id: 'mop', status: 'skipped' as const },
    ];
    expect(doneLast(days).map((d) => d.id)).toEqual([
      'walk',
      'cook',
      'mop',
      'bins',
      'flea',
    ]);
  });
});
