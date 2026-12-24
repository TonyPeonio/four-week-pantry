import { describe, expect, it } from 'vitest';
import { buildCatalog } from '../src/domain/catalog.ts';
import { addOnHand, setMeal } from '../src/domain/commands.ts';
import { addDays } from '../src/domain/dates.ts';
import { applyChange, findSavings, keepsNutrition, mealDifference } from '../src/domain/savings.ts';
import { project } from '../src/domain/shopping.ts';
import { nutritionFor } from '../src/domain/weekNutrition.ts';
import type { AppData } from '../src/domain/types.ts';
import { TODAY, planned } from './helpers.ts';

const total = (d: AppData) => project(d, buildCatalog(d), TODAY).weeks.slice(0, 4).reduce((s, w) => s + w.totalCents, 0);

function check(data: AppData) {
  const ideas = findSavings(data, buildCatalog(data), TODAY);
  const before = total(data);
  for (const idea of ideas) {
    const after = applyChange(data, idea.change);
    expect(before - total(after), idea.title).toBe(idea.savingCents);
    expect(idea.savingCents).toBeGreaterThanOrEqual(100);
    for (let w = 0; w < 4; w++) {
      const start = addDays(TODAY, w * 7);
      const was = nutritionFor(data, buildCatalog(data), start, 7);
      const now = nutritionFor(after, buildCatalog(after), start, 7);
      expect(keepsNutrition(was, now), `${idea.title}, week ${w}`).toBe(true);
      if (was.adequate) expect(now.adequate, `${idea.title}, week ${w}`).toBe(true);
    }
    expect(idea.nutrition.slice(0, 3).map((n) => n.key)).toEqual(idea.change.type === 'smaller' ? [] : ['kcal', 'protein', 'fiber']);
  }
  return ideas;
}

describe('saving ideas', () => {
  it('save exactly what they claim and never cost anyone a nutrient', () => {
    const premium = check(planned({ mode: 'premium', seed: 2 }));
    expect(premium.length).toBeGreaterThanOrEqual(4);
    expect(new Set(premium.map((i) => i.kind)).size).toBeGreaterThanOrEqual(3);
  });

  it('work for balanced plans too', () => {
    expect(check(planned({ seed: 5 })).length).toBeGreaterThan(0);
  });

  it('suggest food from the freezer when there is some', () => {
    const data = planned({
      seed: 3, mode: 'premium',
      change: (d) => void Object.assign(d, addOnHand(d, buildCatalog(d), TODAY, { ingredientId: 'ground_turkey', grams: 9000, location: 'freezer' })),
    });
    const ideas = check(data);
    expect(ideas.some((i) => i.kind === 'stock' && /ground turkey/i.test(i.detail))).toBe(true);
  });

  it('swap fresh produce for frozen in every meal at once', () => {
    let data = planned({ seed: 4 });
    for (const d of [1, 3, 8, 10, 15, 17]) data = setMeal(data, addDays(TODAY, d), 'breakfast', { recipeId: 'blueberry-parfait' });
    const change = { type: 'frozen' as const, from: 'blueberries', to: 'fz_blueberries', meals: [1, 3].map((d) => ({ date: addDays(TODAY, d), slot: 'breakfast' as const })) };
    const next = applyChange(data, change);
    expect(next.days[addDays(TODAY, 1)]!.breakfast!.subs).toEqual({ blueberries: 'fz_blueberries' });
    expect(next.days[addDays(TODAY, 8)]!.breakfast!.subs).toBeUndefined();
    // Choosing another recipe drops the swap.
    expect(setMeal(next, addDays(TODAY, 1), 'breakfast', { recipeId: 'bran-banana' }).days[addDays(TODAY, 1)]!.breakfast!.subs).toBeUndefined();
  });

  it('show what the changed meal itself gives up, not an average that hides it', () => {
    const data = setMeal(planned({ seed: 4 }), TODAY, 'dinner', { recipeId: 'roast-salmon-potato' });
    const change = { type: 'meal' as const, date: TODAY, slot: 'dinner' as const, recipeId: 'lentil-dal' };
    const rows = mealDifference(data, applyChange(data, change), buildCatalog(data), change);
    expect(rows.find((r) => r.key === 'protein')!.change).toBeLessThan(-5);
    expect(rows.find((r) => r.key === 'fiber')!.change).toBeGreaterThan(3);
    // Salmon is rich in these, so the loss is named.
    expect(['vitD', 'b12']).toContain(rows[3]!.key);
    expect(rows[3]!.change).toBeLessThan(0);
    // Changing it back is the exact opposite.
    const back = { ...change, recipeId: 'roast-salmon-potato' };
    const reverse = mealDifference(applyChange(data, change), data, buildCatalog(data), back);
    for (const i of [0, 1, 2]) expect(reverse[i]!.change).toBeCloseTo(-rows[i]!.change, 6);
  });

  it('leave locked meals alone', () => {
    let data = planned({ mode: 'premium', seed: 2 });
    for (const [date, day] of Object.entries(data.days)) for (const slot of Object.keys(day)) data = setMeal(data, date, slot as 'dinner', { locked: true });
    expect(findSavings(data, buildCatalog(data), TODAY).every((i) => i.change.type === 'smaller')).toBe(true);
  });

  it('have nothing to say without a plan', () => {
    const data = planned({ days: 7, effort: 0.1 });
    data.days = {};
    expect(findSavings(data, buildCatalog(data), TODAY)).toEqual([]);
  });
});
