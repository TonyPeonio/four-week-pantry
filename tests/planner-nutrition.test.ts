import { describe, expect, it } from 'vitest';
import { buildCatalog } from '../src/domain/catalog.ts';
import { addDays } from '../src/domain/dates.ts';
import { type AppData, type Mode } from '../src/domain/types.ts';
import { nutritionFor } from '../src/domain/weekNutrition.ts';
import { TODAY, planned } from './helpers.ts';

const weeksOf = (data: AppData) => [0, 1, 2, 3].map((w) => nutritionFor(data, buildCatalog(data), addDays(TODAY, w * 7), 7));

describe('nutrition comes before the budget', () => {
  it.each(['economy', 'balanced', 'premium', 'pantry'] as Mode[])('meets every essential nutrient target every week in %s mode', (mode) => {
    for (const seed of [11, 12, 13]) {
      for (const week of weeksOf(planned({ mode, seed }))) {
        expect(week.members.flatMap((m) => m.short), `${mode} seed ${seed}`).toEqual([]);
        expect(week.adequate).toBe(true);
      }
    }
  });
});
