import { describe, expect, it } from 'vitest';
import { INGREDIENTS } from '../src/data/ingredients.ts';
import { shelfAmount } from '../src/ui/format.ts';

const food = (id: string) => INGREDIENTS.find((i) => i.id === id)!;

describe('amounts on a shelf', () => {
  it('counts cans and eggs, and gives a weight when there is less than a quarter of one', () => {
    expect(shelfAmount(food('eggs'), food('eggs').piece!.grams * 7, 'us')).toBe('7 eggs');
    expect(shelfAmount(food('crushed_tomatoes'), 794, 'us')).toBe('1 can');
    expect(shelfAmount(food('crushed_tomatoes'), 32, 'us')).toBe('1.1 oz');
    expect(shelfAmount(food('crushed_tomatoes'), 32, 'metric')).toBe('32 g');
  });

  it('never shows a real amount as zero', () => {
    for (const i of INGREDIENTS) {
      for (const grams of [2, 10, 40, 150, 600]) expect(shelfAmount(i, grams, 'us'), `${i.id} ${grams}`).not.toMatch(/^0 /);
    }
  });
});
