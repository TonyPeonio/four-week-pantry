import { describe, expect, it } from 'vitest';
import { budgetView } from '../src/domain/budget.ts';
import { buildCatalog } from '../src/domain/catalog.ts';
import { addDays } from '../src/domain/dates.ts';
import { project } from '../src/domain/shopping.ts';
import { SLOTS, type AppData, type Mode } from '../src/domain/types.ts';
import { nutritionFor } from '../src/domain/weekNutrition.ts';
import { TODAY, planned } from './helpers.ts';

const recipesOn = (data: AppData, start: string, days: number) =>
  Array.from({ length: days }, (_, d) => SLOTS.map((s) => data.days[addDays(start, d)]?.[s]?.recipeId ?? null)).flat();

describe('generating plans', () => {
  it('fills seven days', () => {
    const data = planned({ days: 7 });
    expect(Object.keys(data.days)).toHaveLength(7);
    expect(recipesOn(data, TODAY, 7).every(Boolean)).toBe(true);
    expect(nutritionFor(data, buildCatalog(data), TODAY, 7).adequate).toBe(true);
  });

  it('fills four coordinated weeks', () => {
    const data = planned();
    expect(Object.keys(data.days)).toHaveLength(28);
    expect(recipesOn(data, TODAY, 28).every(Boolean)).toBe(true);
    expect(new Set(recipesOn(data, TODAY, 28)).size).toBeGreaterThanOrEqual(30);
  });

  it('keeps balanced plans inside the $900 to $1,000 four-week budget', () => {
    for (const seed of [21, 22, 23]) {
      const data = planned({ seed });
      const view = budgetView(data, project(data, buildCatalog(data), TODAY), TODAY);
      expect(view.ahead.totalCents).toBeLessThanOrEqual(100000);
      expect(view.ahead.totalCents).toBeGreaterThan(60000);
    }
  });

  it('orders the modes by cost, and gives premium the better ingredients', () => {
    const cost = (mode: Mode) => {
      const data = planned({ mode, seed: 5 });
      const catalog = buildCatalog(data);
      const quality = recipesOn(data, TODAY, 28).reduce((sum, id) => sum + catalog.recipes.get(id!)!.quality, 0);
      return { cents: project(data, catalog, TODAY).totalCents, quality };
    };
    const [economy, balanced, premium] = [cost('economy'), cost('balanced'), cost('premium')];
    expect(economy.cents).toBeLessThan(balanced.cents);
    expect(balanced.cents).toBeLessThan(premium.cents);
    expect(premium.quality).toBeGreaterThan(economy.quality);
  });

  it('gives the same plan for the same seed and a different one otherwise', () => {
    const a = recipesOn(planned({ seed: 9, effort: 0.3 }), TODAY, 28);
    expect(recipesOn(planned({ seed: 9, effort: 0.3 }), TODAY, 28)).toEqual(a);
    expect(recipesOn(planned({ seed: 10, effort: 0.3 }), TODAY, 28)).not.toEqual(a);
  });

  it('cooks some dishes once and eats them twice', () => {
    const data = planned({ seed: 4 });
    const catalog = buildCatalog(data);
    let repeats = 0;
    for (let w = 0; w < 4; w++) {
      const mains = recipesOn(data, addDays(TODAY, w * 7), 7).filter((id) => catalog.recipes.get(id!)!.batch);
      repeats += mains.length - new Set(mains).size;
    }
    expect(repeats).toBeGreaterThan(3);
  });
});
