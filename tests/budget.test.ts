import { describe, expect, it } from 'vitest';
import { budgetView, explainBudget, groceryTotal, receiptTotal } from '../src/domain/budget.ts';
import { buildCatalog } from '../src/domain/catalog.ts';
import { logMeal, takeFromLot } from '../src/domain/commands.ts';
import { addDays } from '../src/domain/dates.ts';
import { emptyData } from '../src/domain/defaults.ts';
import { project } from '../src/domain/shopping.ts';
import type { AppData } from '../src/domain/types.ts';
import { NOW, TODAY, buy, draft, line, planned, spend } from './helpers.ts';

const view = (data: AppData, today = TODAY) => budgetView(data, project(data, buildCatalog(data), today), today);
const explain = (data: AppData, today = TODAY) => {
  const p = project(data, buildCatalog(data), today);
  return explainBudget(data, budgetView(data, p, today), p, buildCatalog(data), today);
};
/** Spends the given amounts in weeks counted back from today: index 0 is this week. */
const history = (...cents: number[]) => {
  let data = emptyData(addDays(TODAY, -7 * (cents.length - 1)));
  data.settings.weekStart = 4;
  cents.forEach((c, back) => {
    if (c) data = buy(data, { date: addDays(TODAY, -7 * back), lines: [spend(c)] });
  });
  return data;
};

describe('explaining a week over the usual amount', () => {
  it('names the Costco share and the first week instead of guessing', () => {
    let data = history(40000, 30000, 30000, 0);
    data = buy(data, { store: 'costco', date: addDays(TODAY, -21), lines: [spend(12000)] });
    data = buy(data, { store: 'walmart', date: addDays(TODAY, -21), lines: [spend(24000)] });
    const reasons = explain(data).reasons.join('\n');
    expect(reasons).toContain('This week comes to $400, above your usual $250. None of it is a Costco restock.');
    expect(reasons).toContain('comes to $360, above your usual $250. $120 of it is from Costco. It is your first week on record');
    expect(reasons.match(/first week on record/g)).toHaveLength(1);
  });
});

describe('default budget', () => {
  it('matches the household’s preferences', () => {
    const { settings, members } = emptyData(TODAY);
    expect(members).toHaveLength(3);
    expect([settings.weeklyMinCents, settings.weeklyMaxCents]).toEqual([22500, 25000]);
    expect([settings.fourWeekTargetCents, settings.fourWeekUpperCents]).toEqual([90000, 100000]);
    expect([settings.annualMinCents, settings.annualMaxCents]).toEqual([1170000, 1300000]);
    expect(settings.flexibleWeekly).toBe(true);
    expect(settings.mode).toBe('balanced');
    expect(settings.stores).toEqual({ costco: true, walmart: true });
  });
});

describe('rolling four weeks', () => {
  it('adds this week and the three before it, and nothing older', () => {
    const v = view(history(10000, 20000, 30000, 25000, 99999));
    expect(v.rolling.actualCents).toBe(85000);
    expect(v.rolling.averageCents).toBe(21250);
    expect(v.rolling.remainingCents).toBe(5000);
    expect(v.rolling.remainingUpperCents).toBe(15000);
  });

  it('does not reset when a month or year begins', () => {
    const data = history(10000, 20000, 30000, 25000);
    // One week later is Dec 31, two weeks later is Jan 7.
    expect(view(data, '2026-12-31').rolling.actualCents).toBe(60000);
    expect(view(data, '2027-01-07').rolling.actualCents).toBe(30000);
    expect(view(data, '2027-01-01').rolling.actualCents).toBe(60000);
  });

  it('lets one bulk week run high while the four weeks stay on target', () => {
    const v = view(history(15000, 41000, 14000, 16000));
    expect(v.weeks.find((w) => w.index === -1)!.actualCents).toBeGreaterThan(25000);
    expect(v.rolling.status).toBe('within');
  });

  it('averages only over weeks that were tracked', () => {
    const v = view(history(20000, 24000));
    expect(v.rolling.trackedWeeks).toBe(2);
    expect(v.rolling.averageCents).toBe(22000);
    expect(v.weeks.filter((w) => w.untracked).map((w) => w.index)).toEqual([-3, -2]);
  });

  it('computes each week’s own rolling total', () => {
    const v = view(history(1000, 2000, 3000, 4000, 5000, 6000));
    expect(v.weeks.slice(0, 4).map((w) => w.rollingCents)).toEqual([15000, 18000, 14000, 10000]);
  });
});

describe('actual and projected spending', () => {
  const plan = planned();
  const p = project(plan, buildCatalog(plan), TODAY);

  it('stay separate', () => {
    const v = view(plan);
    expect(v.rolling.actualCents).toBe(0);
    expect(v.current.projectedCents).toBe(p.weeks[0]!.totalCents);
    expect(v.ahead.projectedCents).toBe(p.totalCents);
    expect(v.ahead.totalCents).toBe(p.totalCents);
    expect(v.ahead.plannedWeeks).toBe(4);
  });

  it('a purchase moves money from projected to actual', () => {
    const items = p.weeks[0]!.items;
    const bought = buy(plan, {
      lines: items.map((i) => line({ ingredientId: i.ingredient.id, packageId: i.pack.id, quantity: i.count, grams: i.grams, cents: i.cents, category: i.ingredient.category, location: i.ingredient.home })),
    });
    const v = view(bought);
    expect(v.current.actualCents).toBe(p.weeks[0]!.totalCents);
    expect(v.current.projectedCents).toBe(0);
    expect(v.ahead.totalCents).toBe(p.totalCents);
  });

  it('never invents an estimate for a week without a plan', () => {
    const v = view(planned({ days: 7, effort: 0.3 }));
    expect(v.weeks.filter((w) => w.index > 0).every((w) => !w.hasPlan && w.projectedCents === 0)).toBe(true);
    expect(v.ahead.plannedWeeks).toBe(1);
  });
});

describe('what counts as groceries', () => {
  it('leaves out household supplies and shares tax and discounts fairly', () => {
    const p = draft({ lines: [spend(8000), { ...spend(2000), category: 'nonfood' }], taxCents: 200, discountCents: 1000 });
    expect(receiptTotal(p)).toBe(9200);
    expect(groceryTotal(p)).toBe(7360);
  });

  it('splits spending by store and by food', () => {
    let data = emptyData(TODAY);
    data = buy(data, { store: 'costco', lines: [line({ cents: 1499 })] });
    data = buy(data, { store: 'walmart', lines: [line({ cents: 1000, ingredientId: 'salmon', packageId: 'salmon-w0', grams: 454, category: 'seafood', location: 'freezer' })] });
    const v = view(data);
    expect(v.byStore).toEqual({ costco: 1499, walmart: 1000, other: 0 });
    expect(v.byCategory).toEqual([{ category: 'grains', cents: 1499 }, { category: 'seafood', cents: 1000 }]);
  });
});

describe('checkout, eaten, on hand and wasted', () => {
  it('always balance', () => {
    let data = planned();
    const items = project(data, buildCatalog(data), TODAY).weeks[0]!.items;
    data = buy(data, {
      lines: items.map((i) => line({ ingredientId: i.ingredient.id, packageId: i.pack.id, quantity: i.count, grams: i.grams, cents: i.cents, category: i.ingredient.category, location: i.ingredient.home })),
    });
    const c = buildCatalog(data);
    for (const slot of ['breakfast', 'lunch', 'dinner'] as const) data = logMeal(data, c, TODAY, slot, TODAY, NOW);
    data = takeFromLot(data, data.lots.find((l) => l.grams > 200)!.id, 100, 'waste', TODAY);
    const v = view(data);
    expect(v.current.eatenCents).toBeGreaterThan(0);
    expect(v.current.wasteCents).toBeGreaterThan(0);
    expect(Math.abs(v.current.actualCents - v.current.eatenCents - v.current.wasteCents - v.inventoryCents)).toBeLessThanOrEqual(3);
  });
});

describe('annual pace', () => {
  it('compares the current average with the yearly range', () => {
    expect(view(history(23000, 23000, 23000, 23000)).annual).toMatchObject({ paceCents: 1196000, status: 'within' });
    expect(view(history(30000, 30000, 30000, 30000)).annual.status).toBe('above');
    expect(view(history(10000, 10000, 10000, 10000)).annual.status).toBe('below');
  });
});

describe('explaining an overrun', () => {
  it('says so plainly when the limit is passed', () => {
    const e = explain(history(30000, 30000, 30000, 20000));
    expect(e.tone).toBe('over');
    expect(e.headline).toContain('$1,100');
    expect(e.headline).toContain('$100 past your $1,000 limit');
    expect(e.reasons.join(' ')).toContain('not cut below');
  });

  it('separates over target from over the limit', () => {
    const e = explain(history(25000, 25000, 25000, 20000));
    expect(e.tone).toBe('stretch');
    expect(e.headline).toContain('$50 over your $900 target');
    expect(e.headline).toContain('still under your $1,000 limit');
  });

  it('points at Costco restocks, food still on hand and higher prices', () => {
    let data = history(0, 25000, 25000, 20000);
    data = buy(data, { store: 'costco', lines: [line({ packageId: 'white_rice-c1', grams: 11340, cents: 2499 }), spend(26000)] });
    const text = explain(data).reasons.join(' ');
    expect(text).toContain('Costco restock');
    expect(text).toContain('still in your kitchen');
    expect(text).toContain('higher than this site’s starting estimates'.replace('’', "'"));
  });

  it('is quiet when all is well', () => {
    const e = explain(history(20000, 20000, 20000, 20000));
    expect(e.tone).toBe('within');
    expect(e.reasons).toHaveLength(0);
  });

  it('warns when only the plan would go over', () => {
    const data = planned({ mode: 'premium', change: (d) => (d.settings.fourWeekTargetCents = 40000, d.settings.fourWeekUpperCents = 50000) });
    const e = explain(data);
    expect(e.tone).toBe('over');
    expect(e.headline).toContain('Spending so far is on target');
  });
});
