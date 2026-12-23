import type { RecipeIngredient } from '@homefarer/shared';
import { describe, expect, it } from 'vitest';

import { ingredientsToText, textToIngredients } from '../src/lib/recipe-text';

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
