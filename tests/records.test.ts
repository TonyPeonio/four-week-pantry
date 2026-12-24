import { describe, expect, it } from 'vitest';
import { buildCatalog } from '../src/domain/catalog.ts';
import {
  addOnHand, confirmPurchase, correctLot, deletePurchase, deleteRecipe, findDuplicate, fingerprintOf, logMeal, moveLot, saveRecipe, setHouseholdSize,
  setMeal, setPrice, takeFromLot, unlogMeal,
} from '../src/domain/commands.ts';
import { addDays } from '../src/domain/dates.ts';
import { emptyData } from '../src/domain/defaults.ts';
import type { AppData } from '../src/domain/types.ts';
import { NOW, TODAY, buy, draft, line, planned } from './helpers.ts';

const confirm = (data: AppData, d: ReturnType<typeof draft>, options = {}) => confirmPurchase(data, buildCatalog(data), d, TODAY, NOW, options);
const grams = (data: AppData, id: string) => data.lots.filter((l) => l.ingredientId === id).reduce((s, l) => s + l.grams, 0);

describe('confirming a purchase', () => {
  it('records the money and stocks the pantry once', () => {
    const data = buy(emptyData(TODAY), {});
    expect(data.purchases).toHaveLength(1);
    expect(data.lots).toHaveLength(1);
    expect(data.lots[0]).toMatchObject({ ingredientId: 'white_rice', grams: 2268, location: 'pantry', expires: addDays(TODAY, 700) });
    expect(data.lots[0]!.centsPerGram * 2268).toBeCloseTo(337);
  });

  it('changes nothing until it is confirmed, and refuses incomplete entries', () => {
    const data = emptyData(TODAY);
    const cases = [
      draft({ lines: [] }), draft({ date: addDays(TODAY, 1) }), draft({ lines: [line({ grams: 0 })] }), draft({ lines: [line({ cents: NaN })] }),
      draft({ lines: [line({ description: ' ' })] }), draft({ discountCents: 99999 }), draft({ lines: [line({ quantity: 0 })] }),
      draft({ date: '' }), draft({ date: '2026-02-30' }), draft({ taxCents: NaN }), draft({ lines: [line({ cents: 1e12 })] }), draft({ lines: [line({ grams: 1e12 })] }),
    ];
    for (const d of cases) expect(confirm(data, d)).toMatchObject({ ok: false, reason: 'invalid' });
    expect(data).toEqual(emptyData(TODAY));
  });

  it('ignores a double click', () => {
    const d = draft();
    const once = confirm(emptyData(TODAY), d);
    if (!once.ok) throw new Error('refused');
    const twice = confirm(once.data, d);
    expect(twice.ok && twice.data).toBe(once.data);
  });

  it('spreads tax and discounts over the food', () => {
    const data = buy(emptyData(TODAY), { lines: [line({ cents: 1000 }), line({ cents: 1000, category: 'nonfood', ingredientId: null, packageId: null, grams: 0 })], taxCents: 200 });
    expect(data.lots[0]!.centsPerGram * 2268).toBeCloseTo(1100);
  });
});

describe('duplicate receipts', () => {
  const data = buy(emptyData(TODAY), { receiptNumber: '1234 5678', photoHash: 'abc', lines: [line({ cents: 500 }), line({ cents: 700, ingredientId: 'oats', packageId: 'oats-w0', grams: 1191 })] });

  it('blocks the same photo and the same receipt number outright', () => {
    for (const d of [draft({ photoHash: 'abc' }), draft({ receiptNumber: '12345678'.replace('5678', ' 5678') })]) {
      const r = confirm(data, d, { separate: true });
      expect(r).toMatchObject({ ok: false, reason: 'duplicate', duplicate: { certain: true } });
    }
  });

  it('blocks identical contents in any order, unless it really was a second trip', () => {
    const again = draft({ lines: [line({ cents: 700, ingredientId: 'oats', packageId: 'oats-w0', grams: 1191 }), line({ cents: 500 })] });
    expect(fingerprintOf(again)).toBe(data.purchases[0]!.fingerprint);
    expect(confirm(data, again)).toMatchObject({ ok: false, duplicate: { kind: 'identical', certain: false } });
    const allowed = confirm(data, again, { separate: true });
    expect(allowed.ok && allowed.data.purchases).toHaveLength(2);
  });

  it('asks about a receipt with the same store, day and total', () => {
    expect(findDuplicate(data, draft({ lines: [line({ cents: 1200 })] }))).toMatchObject({ kind: 'similar' });
    expect(findDuplicate(data, draft({ store: 'costco', lines: [line({ cents: 1200 })] }))).toBeNull();
    expect(findDuplicate(data, draft({ lines: [line({ cents: 1201 })] }))).toBeNull();
  });

  it('leaves money and pantry untouched when it blocks', () => {
    confirm(data, draft({ photoHash: 'abc' }));
    expect(data.purchases).toHaveLength(1);
    expect(data.lots).toHaveLength(2);
  });
});

describe('correcting and deleting purchases', () => {
  const start = () => {
    let data = setMeal(emptyData(TODAY), TODAY, 'dinner', { recipeId: 'tilapia-rice' });
    const d = draft({ lines: [line({ grams: 2268, cents: 337 })] });
    const r = confirm(data, d);
    if (!r.ok) throw new Error('refused');
    data = logMeal(r.data, buildCatalog(r.data), TODAY, 'dinner', TODAY, NOW);
    return { data, d };
  };

  it('keeps eaten food eaten when the size or price is corrected', () => {
    const { data, d } = start();
    const eaten = 2268 - grams(data, 'white_rice');
    expect(eaten).toBeGreaterThan(100);
    const fixed = confirm(data, { ...d, lines: [{ ...d.lines[0]!, grams: 4536, quantity: 2, cents: 674 }] }, { replacing: d.id });
    if (!fixed.ok) throw new Error('refused');
    expect(fixed.data.purchases).toHaveLength(1);
    expect(grams(fixed.data, 'white_rice')).toBeCloseTo(4536 - eaten);
    const undone = unlogMeal(fixed.data, fixed.data.foodLogs[0]!.id);
    expect(grams(undone, 'white_rice')).toBeCloseTo(4536);
  });

  it('removes the money and the remaining food, and survives undoing the meal afterwards', () => {
    const { data, d } = start();
    const gone = deletePurchase(data, d.id);
    expect(gone.purchases).toHaveLength(0);
    expect(grams(gone, 'white_rice')).toBe(0);
    expect(gone.foodLogs).toHaveLength(1);
    expect(grams(unlogMeal(gone, gone.foodLogs[0]!.id), 'white_rice')).toBe(0);
  });
});

describe('learning prices', () => {
  it('uses the latest receipt, falls back when it is deleted, and scales weighed items', () => {
    let data = buy(emptyData(TODAY), { date: addDays(TODAY, -9), lines: [line({ cents: 350 })] });
    data = buy(data, { date: addDays(TODAY, -2), lines: [line({ cents: 400 })] });
    expect(data.prices['white_rice-w0']).toMatchObject({ cents: 400, source: 'receipt' });
    data = buy(data, { date: addDays(TODAY, -5), lines: [line({ cents: 999 })] });
    expect(data.prices['white_rice-w0']!.cents).toBe(400);
    data = deletePurchase(data, data.purchases[1]!.id);
    expect(data.prices['white_rice-w0']!.cents).toBe(999);
    data = buy(data, { lines: [line({ ingredientId: 'chicken_breast', packageId: 'chicken_breast-w1', grams: 1500, cents: 1200, category: 'meat', location: 'freezer' })] });
    expect(data.prices['chicken_breast-w1']!.cents).toBe(Math.round((1200 / 1500) * 1361));
  });

  it('keeps a price typed in by hand until a newer receipt arrives', () => {
    let data = setPrice(emptyData(TODAY), 'white_rice-w0', 555, addDays(TODAY, -3));
    data = buy(data, { date: addDays(TODAY, -8), lines: [line({ cents: 300 })] });
    expect(data.prices['white_rice-w0']!.cents).toBe(555);
    data = buy(data, { lines: [line({ cents: 310 })] });
    expect(data.prices['white_rice-w0']!.cents).toBe(310);
  });
});

describe('eating', () => {
  it('takes food from the oldest lot, once, and can be undone exactly', () => {
    let data = setMeal(emptyData(TODAY), TODAY, 'dinner', { recipeId: 'tilapia-rice' });
    const catalog = buildCatalog(data);
    data = addOnHand(data, catalog, TODAY, { ingredientId: 'white_rice', grams: 100, location: 'pantry', expires: addDays(TODAY, 5) });
    data = addOnHand(data, catalog, TODAY, { ingredientId: 'white_rice', grams: 900, location: 'pantry' });
    const eaten = logMeal(data, catalog, TODAY, 'dinner', TODAY, NOW);
    expect(eaten.lots[0]!.grams).toBe(0);
    expect(eaten.lots[1]!.grams).toBeLessThan(900);
    expect(logMeal(eaten, catalog, TODAY, 'dinner', TODAY, NOW)).toBe(eaten);
    expect(eaten.foodLogs[0]!.untracked.map((u) => u.ingredientId)).toContain('tilapia');
    const undone = unlogMeal(eaten, eaten.foodLogs[0]!.id);
    expect(undone.lots.map((l) => Math.round(l.grams))).toEqual([100, 900]);
    expect(undone.events).toEqual(data.events);
  });

  it('never uses expired food or logs a future meal', () => {
    let data = setMeal(emptyData(TODAY), TODAY, 'dinner', { recipeId: 'tilapia-rice' });
    data = setMeal(data, addDays(TODAY, 1), 'dinner', { recipeId: 'tilapia-rice' });
    const catalog = buildCatalog(data);
    data = addOnHand(data, catalog, TODAY, { ingredientId: 'white_rice', grams: 900, location: 'pantry', expires: addDays(TODAY, -1) });
    expect(logMeal(data, catalog, TODAY, 'dinner', TODAY, NOW).lots[0]!.grams).toBe(900);
    expect(logMeal(data, catalog, addDays(TODAY, 1), 'dinner', TODAY, NOW)).toBe(data);
  });

  it('keeps logged meals from being edited', () => {
    let data = planned({ days: 7, effort: 0.2 });
    data = logMeal(data, buildCatalog(data), TODAY, 'lunch', TODAY, NOW);
    expect(setMeal(data, TODAY, 'lunch', { recipeId: 'beef-stew' })).toBe(data);
  });
});

describe('pantry', () => {
  it('counts throwing away as waste but a recount as neither', () => {
    let data = addOnHand(emptyData(TODAY), buildCatalog(emptyData(TODAY)), TODAY, { ingredientId: 'milk', grams: 1000, location: 'fridge' });
    const id = data.lots[0]!.id;
    data = takeFromLot(data, id, 300, 'waste', TODAY);
    data = correctLot(data, id, { grams: 500 }, TODAY);
    expect(data.lots[0]!.grams).toBe(500);
    expect(data.events.map((e) => [e.type, e.grams])).toEqual([['onhand', 1000], ['waste', -300], ['adjust', -200]]);
    expect(takeFromLot(data, id, 9999, 'waste', TODAY).lots[0]!.grams).toBe(0);
  });

  it('gives frozen food more time, but not food that is already past its date', () => {
    let data = addOnHand(emptyData(TODAY), buildCatalog(emptyData(TODAY)), TODAY, { ingredientId: 'chicken_breast', grams: 1000, location: 'fridge' });
    const catalog = buildCatalog(data);
    expect(data.lots[0]!.expires).toBe(addDays(TODAY, 2));
    expect(moveLot(data, catalog, data.lots[0]!.id, 'freezer', TODAY).lots[0]!.expires).toBe(addDays(TODAY, 270));
    expect(moveLot(data, catalog, data.lots[0]!.id, 'freezer', addDays(TODAY, 3))).toBe(data);
    expect(moveLot(data, catalog, data.lots[0]!.id, 'pantry', TODAY)).toBe(data);
  });
});

describe('household and recipes', () => {
  it('grows and shrinks the household', () => {
    const data = emptyData(TODAY);
    expect(setHouseholdSize(data, 5).members).toHaveLength(5);
    expect(setHouseholdSize(data, 1).members).toEqual([data.members[0]]);
    expect(setHouseholdSize(data, 0).members).toHaveLength(1);
    expect(new Set(setHouseholdSize(data, 8).members.map((m) => m.id)).size).toBe(8);
  });

  it('plans with a household recipe and cleans up when it is deleted', () => {
    let data = saveRecipe(emptyData(TODAY), {
      id: 'mine', name: 'Family rice', slots: ['dinner'], items: [{ id: 'white_rice', grams: 100 }], active: 5, total: 20, quality: 3, cooked: true, batch: false, steps: [],
    });
    data = setMeal(data, TODAY, 'dinner', { recipeId: 'mine' });
    expect(buildCatalog(data).recipes.get('mine')!.custom).toBe(true);
    data = deleteRecipe(data, 'mine');
    expect(data.days[TODAY]).toBeUndefined();
    expect(data.customRecipes).toHaveLength(0);
  });
});
