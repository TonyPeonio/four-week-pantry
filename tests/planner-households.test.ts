import { describe, expect, it } from 'vitest';
import { buildCatalog, recipeAllowed, recipeItems, recipeKcal } from '../src/domain/catalog.ts';
import { addDays } from '../src/domain/dates.ts';
import { generatePlan } from '../src/domain/planner.ts';
import { portionsFor, project } from '../src/domain/shopping.ts';
import { SLOTS, type AppData, type Mode } from '../src/domain/types.ts';
import { nutritionFor } from '../src/domain/weekNutrition.ts';
import { TODAY, planned } from './helpers.ts';

const weeksOf = (data: AppData) => [0, 1, 2, 3].map((w) => nutritionFor(data, buildCatalog(data), addDays(TODAY, w * 7), 7));
const recipesOn = (data: AppData, start: string, days: number) =>
  Array.from({ length: days }, (_, d) => SLOTS.map((s) => data.days[addDays(start, d)]?.[s]?.recipeId ?? null)).flat();

describe('different households', () => {
  const adequate = (change: (d: AppData) => void, mode: Mode = 'balanced') => {
    const data = planned({ change, seed: 3, mode });
    return { data, weeks: weeksOf(data) };
  };

  it('feeds one person', () => {
    const { data, weeks } = adequate((d) => (d.members = [d.members[1]!]));
    expect(weeks.every((w) => w.adequate)).toBe(true);
    expect(project(data, buildCatalog(data), TODAY).totalCents).toBeLessThan(60000);
  });

  it('feeds six people of different ages', () => {
    const { weeks } = adequate((d) => {
      d.members = [...d.members, { ...d.members[0]!, id: 'm4', age: 68 }, { ...d.members[1]!, id: 'm5', age: 16, weightKg: 56 }, { ...d.members[0]!, id: 'm6', age: 7, heightCm: 122, weightKg: 23 }];
    });
    expect(weeks.flatMap((w) => w.members.flatMap((m) => m.short.map((s) => `${m.memberId} ${s.key} ${s.share}`)))).toEqual([]);
  });

  it('plans without meat or fish', () => {
    const { data, weeks } = adequate((d) => (d.settings.avoid = ['beef', 'pork', 'poultry', 'fish', 'shellfish']));
    const catalog = buildCatalog(data);
    for (const id of recipesOn(data, TODAY, 28)) expect(recipeAllowed(catalog, catalog.recipes.get(id!)!)).toBe(true);
    expect(weeks.every((w) => w.adequate)).toBe(true);
  });

  it('never serves an avoided food, whatever else happens', () => {
    for (const avoid of [['peanut', 'treenut'], ['gluten'], ['dairy'], ['egg', 'shellfish']] as AppData['settings']['avoid'][]) {
      const data = planned({ effort: 0.3, change: (d) => (d.settings.avoid = avoid) });
      const catalog = buildCatalog(data);
      for (const id of recipesOn(data, TODAY, 28)) {
        for (const item of recipeItems(catalog.recipes.get(id!)!, data.settings)) {
          expect(catalog.ingredients.get(item.id)!.contains?.some((c) => avoid.includes(c)) ?? false, `${id}: ${item.id}`).toBe(false);
        }
      }
    }
  });

  it('gives everyone a portion sized to them', () => {
    const data = planned({ days: 7, effort: 0.3 });
    const recipe = buildCatalog(data).recipes.get(data.days[TODAY]!.dinner!.recipeId!)!;
    const portions = portionsFor(data.members, 'dinner', recipeKcal(recipe));
    expect(portions.m1).toBeGreaterThan(portions.m2!);
    expect(portions.m2).toBeGreaterThanOrEqual(portions.m3!);
  });

  it('says when too few recipes are left to plan well', () => {
    const data = planned({ days: 7, effort: 0.2 });
    data.settings.avoid = ['dairy', 'egg', 'gluten', 'soy', 'peanut', 'treenut', 'sesame', 'fish', 'shellfish', 'poultry', 'beef', 'pork'];
    const result = generatePlan(data, buildCatalog(data), TODAY, { start: TODAY, days: 7, seed: 1, effort: 0.2 });
    expect(result.thinSlots.length).toBeGreaterThan(0);
  });
});
