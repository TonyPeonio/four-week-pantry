import { describe, expect, it } from 'vitest';
import { buildCatalog } from '../src/domain/catalog.ts';
import { addOnHand, applyPlan, clearDays, logMeal, setMeal } from '../src/domain/commands.ts';
import { addDays } from '../src/domain/dates.ts';
import { generatePlan } from '../src/domain/planner.ts';
import { project } from '../src/domain/shopping.ts';
import { SLOTS, type AppData, type Mode } from '../src/domain/types.ts';
import { nutritionFor } from '../src/domain/weekNutrition.ts';
import { NOW, TODAY, planned } from './helpers.ts';

const weeksOf = (data: AppData) => [0, 1, 2, 3].map((w) => nutritionFor(data, buildCatalog(data), addDays(TODAY, w * 7), 7));
const recipesOn = (data: AppData, start: string, days: number) =>
  Array.from({ length: days }, (_, d) => SLOTS.map((s) => data.days[addDays(start, d)]?.[s]?.recipeId ?? null)).flat();

describe('changing part of a plan', () => {
  const data = planned({ seed: 6 });
  const week2 = addDays(TODAY, 7);

  it('rebuilds one week and leaves the others exactly as they were', () => {
    const request = { start: week2, days: 7, seed: 99 };
    const next = applyPlan(data, generatePlan(data, buildCatalog(data), TODAY, request), request, TODAY);
    expect(recipesOn(next, TODAY, 7)).toEqual(recipesOn(data, TODAY, 7));
    expect(recipesOn(next, addDays(TODAY, 14), 14)).toEqual(recipesOn(data, addDays(TODAY, 14), 14));
    expect(recipesOn(next, week2, 7)).not.toEqual(recipesOn(data, week2, 7));
    expect(weeksOf(next).every((w) => w.adequate)).toBe(true);
  });

  it('keeps locked meals, meals out and eaten meals', () => {
    const catalog = buildCatalog(data);
    const lockedDate = addDays(TODAY, 9);
    let d = setMeal(data, lockedDate, 'dinner', { recipeId: 'beef-stew', locked: true });
    d = setMeal(d, addDays(TODAY, 10), 'lunch', { status: 'out' });
    d = logMeal(d, catalog, TODAY, 'breakfast', TODAY, NOW);
    const eaten = d.days[TODAY]!.breakfast;
    const logs = d.foodLogs;
    const request = { start: TODAY, days: 28, seed: 123, effort: 0.5 };
    const next = applyPlan(d, generatePlan(d, catalog, TODAY, request), request, TODAY);
    expect(next.days[lockedDate]!.dinner).toEqual({ id: expect.any(String), recipeId: 'beef-stew', status: 'planned', locked: true });
    expect(next.days[addDays(TODAY, 10)]!.lunch!.status).toBe('out');
    expect(next.days[TODAY]!.breakfast).toBe(eaten);
    expect(next.foodLogs).toBe(logs);
  });

  it('never rewrites the past', () => {
    const later = addDays(TODAY, 3);
    const request = { start: TODAY, days: 28, seed: 7, effort: 0.3 };
    const next = applyPlan(data, generatePlan(data, buildCatalog(data), later, request), request, later);
    expect(recipesOn(next, TODAY, 3)).toEqual(recipesOn(data, TODAY, 3));
    expect(clearDays(next, TODAY, 7, later).days[TODAY]).toEqual(data.days[TODAY]);
  });

  it('updates the shopping lists when one meal changes', () => {
    const before = project(data, buildCatalog(data), TODAY).totalCents;
    let changed = data;
    for (let i = 0; i < 6; i++) changed = setMeal(changed, addDays(TODAY, 15 + i), 'dinner', { recipeId: i % 2 ? 'roast-salmon-potato' : 'salmon-green-beans' });
    expect(project(changed, buildCatalog(changed), TODAY).totalCents).not.toBe(before);
  });
});

describe('use what we have', () => {
  it('plans around food already at home', () => {
    const stock = (d: AppData) => {
      const add = (ingredientId: string, grams: number, location: 'freezer' | 'pantry') => Object.assign(d, addOnHand(d, buildCatalog(d), TODAY, { ingredientId, grams, location }));
      add('ground_turkey', 2700, 'freezer');
      add('beef_chuck', 2200, 'freezer');
      add('white_rice', 5000, 'pantry');
      add('black_beans', 4250, 'pantry');
    };
    const used = (mode: Mode) => {
      const data = planned({ mode, seed: 8, change: stock });
      return project(data, buildCatalog(data), TODAY).fromStockCents;
    };
    const pantry = used('pantry');
    expect(pantry).toBeGreaterThan(used('balanced'));
    expect(pantry).toBeGreaterThan(5000);
  });
});
