import type { RecipeIngredient } from '@homefarer/shared';
import { describe, expect, it } from 'vitest';

import { changedLine, ingredientsToText, renameInSteps, renameLine, textToIngredients } from '../src/lib/recipe-text';

const ing = (i: Partial<RecipeIngredient> & { name: string }): RecipeIngredient => ({ quantity: null, unit: null, note: null, group: null, ...i });

describe('the ingredient editor', () => {
  // Read afresh, each of these would come back different.
  const before = [
    ing({ quantity: 2, name: 'chicken thighs, bone in', note: 'trimmed' }),
    ing({ quantity: 1.234, unit: 'cup', name: 'flour', group: 'For the crust' }),
    ing({ quantity: 3, name: 'garlic', group: 'For the crust' }),
  ];

  it('keeps every line nobody changed', () => {
    expect(textToIngredients(ingredientsToText(before), before)).toEqual(before);
  });

  it('reads only the changed and new lines afresh', () => {
    const text = ingredientsToText(before).replace('3 garlic', '4 garlic') + '\n1 egg';
    expect(textToIngredients(text, before)).toEqual([
      before[0],
      before[1],
      ing({ quantity: 4, unit: 'piece', name: 'garlic', group: 'For the crust' }),
      ing({ quantity: 1, unit: 'piece', name: 'egg', group: 'For the crust' }),
    ]);
  });

  it('follows a line moved to another group', () => {
    expect(textToIngredients('For the top:\n3 garlic', before)).toEqual([{ ...before[2], group: 'For the top' }]);
  });
});

describe('swapping a name the AI chose', () => {
  const onions = ing({ quantity: 4, name: 'spring onions', note: 'sliced, green part too' });

  it('changes the line and nothing else about the ingredient, and back again', () => {
    const text = ingredientsToText([ing({ name: 'salt' }), onions]);
    const back = renameLine(text, 'spring onions', 'scallions', [onions]);
    expect(back).toBe('salt\n4 scallions, sliced, green part too');
    expect(renameLine(back, 'scallions', 'spring onions')).toBe(text);
    expect(renameLine(text, 'leeks', 'scallions')).toBe(text);
  });

  it('follows in the steps, and never doubles a longer name', () => {
    expect(renameInSteps('Slice. Spring onions go in, then more spring onions.', 'spring onions', 'scallions'))
      .toBe('Slice. Scallions go in, then more scallions.');
    expect(renameInSteps('Heat the olive oil. Drizzle extra virgin olive oil.', 'olive oil', 'extra virgin olive oil'))
      .toBe('Heat the extra virgin olive oil. Drizzle extra virgin olive oil.');
  });

  it('knows which line is being typed on', () => {
    expect(changedLine('salt\noil', 'salt\noi')).toBe(1);
    expect(changedLine('salt', 'salt\n2 on')).toBe(1);
    expect(changedLine('salt', 'salt')).toBe(-1);
  });
});
