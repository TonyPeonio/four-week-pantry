import { describe, expect, it } from 'vitest';
import { bulkChecks, saleIdeas } from '../src/domain/bulk.ts';
import { buildCatalog, shoppablePacks, usualCentsPerGram } from '../src/domain/catalog.ts';
import { addOnHand, confirmPurchase, setCostcoWeek, setSmallPack } from '../src/domain/commands.ts';
import { addDays } from '../src/domain/dates.ts';
import { emptyData } from '../src/domain/defaults.ts';
import { isCostcoWeek, project } from '../src/domain/shopping.ts';
import { simulateStock, type StockLot, type StockRules, type Trip } from '../src/domain/stock.ts';
import type { AppData } from '../src/domain/types.ts';
import { NOW, TODAY, buy, draft, line, planned } from './helpers.ts';

const base = emptyData(TODAY);
const catalog = buildCatalog(base);
const rules: StockRules = { mode: 'balanced', maxSupplyDays: 84 };
const trips = (costco: boolean[]): Trip[] => costco.map((c, i) => ({ day: i * 7, costco: c, walmart: true }));

function simulate(id: string, weekly: number[], lots: StockLot[] = [], costco = weekly.map((_, i) => i % 2 === 0), extra: Partial<StockRules> = {}) {
  const demand = new Float64Array(weekly.length * 7);
  weekly.forEach((g, w) => {
    for (const d of [1, 3, 5]) demand[w * 7 + d] = g / 3;
  });
  return simulateStock(catalog.ingredients.get(id)!, demand, lots, trips(costco), shoppablePacks(catalog, id), usualCentsPerGram(catalog, id), { ...rules, ...extra });
}

describe('following one food through the weeks', () => {
  it('buys nothing when there is already enough', () => {
    const r = simulate('white_rice', [400, 400, 400, 400], [{ grams: 2000, expires: 400, centsPerGram: 0.15, location: 'pantry' }]);
    expect(r.buys).toHaveLength(0);
    expect(r.endGrams).toBeCloseTo(400);
  });

  it('uses the oldest food first', () => {
    const r = simulate('greek_yogurt', [900], [
      { grams: 900, expires: 13, centsPerGram: 5, location: 'fridge' }, { grams: 900, expires: 6, centsPerGram: 1, location: 'fridge' },
    ]);
    expect(r.eaten[0]).toBeCloseTo(900);
    expect(r.wasteGrams).toBeGreaterThan(0);
  });

  it('carries leftovers into later weeks before buying more', () => {
    const r = simulate('oats', [500, 500, 100, 100], [], [false, false, false, false]);
    // One 1,191 g canister lasts three weeks; the fourth needs a few grams more than is left.
    expect(r.buys.map((b) => b.trip)).toEqual([0, 3]);
  });

  it('buys chicken in bulk when the household will eat it', () => {
    const r = simulate('chicken_thigh', [900, 900, 900, 900]);
    expect(r.buys[0]!.pack.bulk).toBe(true);
    expect(r.wasteGrams).toBe(0);
  });

  it('refuses a cheaper bulk price when most of the food would spoil', () => {
    const bulk = shoppablePacks(catalog, 'sweet_potatoes').concat([]);
    const cheapUnit = { ...bulk[0]!, id: 'x', store: 'costco' as const, bulk: true, grams: 20_000, cents: 900, centsPerGram: 900 / 20_000 };
    const demand = new Float64Array(28);
    demand[2] = 500;
    const r = simulateStock(catalog.ingredients.get('sweet_potatoes')!, demand, [], trips([true, false, true, false]), [...bulk, cheapUnit], usualCentsPerGram(catalog, 'sweet_potatoes'), rules);
    expect(cheapUnit.centsPerGram).toBeLessThan(bulk[0]!.centsPerGram);
    expect(r.buys[0]!.pack.id).not.toBe('x');
  });

  it('does not bother with bulk for a saving of pennies', () => {
    const r = simulate('cheddar', [120, 0, 0, 0]);
    expect(r.buys[0]!.pack.bulk).toBeUndefined();
  });

  it('counts food that expires unused as waste', () => {
    const r = simulate('spinach', [0, 0], [{ grams: 300, expires: 4, centsPerGram: 1, location: 'fridge' }]);
    expect(r.wasteGrams).toBe(300);
    expect(r.waste[0]).toBeCloseTo(300);
  });

  it('honours a request for the smallest package', () => {
    const r = simulate('chicken_thigh', [500, 500, 500, 500], [], undefined, { smallPackTrips: new Set([0]) });
    expect(r.buys[0]!.pack.grams).toBe(544);
  });
});

/** Everything needed each week must be on hand or on a list by then. */
function expectCovered(data: AppData) {
  const c = buildCatalog(data);
  const p = project(data, c, TODAY);
  for (const [id, demand] of p.demand) {
    const stock = data.lots.filter((l) => l.ingredientId === id && l.grams > 0).map((l) => ({ grams: l.grams, expires: l.expires }));
    const items = p.weeks.flatMap((w) => w.items.filter((i) => i.ingredient.id === id).map((i) => ({ from: w.from, grams: i.grams, expires: i.expires })));
    demand.forEach((need, d) => {
      const date = addDays(TODAY, d);
      for (const i of items.filter((x) => x.from === date)) stock.push({ grams: i.grams, expires: i.expires });
      stock.sort((a, b) => (a.expires < b.expires ? -1 : 1));
      let left = need;
      for (const s of stock) {
        if (s.expires < date) continue;
        const take = Math.min(left, s.grams);
        s.grams -= take;
        left -= take;
      }
      expect(left, `${id} on ${date}`).toBeLessThan(1);
    });
  }
  return p;
}

describe('weekly shopping lists', () => {
  const data = planned();
  const p = project(data, buildCatalog(data), TODAY);

  it('cover every planned meal with food that is still good', () => {
    expectCovered(data);
    expectCovered(planned({ mode: 'economy', seed: 3 }));
    expectCovered(planned({ mode: 'premium', seed: 4 }));
  });

  it('add up exactly', () => {
    for (const w of p.weeks) {
      expect(w.subtotalCents).toBe(w.items.reduce((s, i) => s + i.count * i.pack.cents, 0));
      expect(w.totalCents).toBe(w.subtotalCents + w.taxCents);
      for (const i of w.items) expect(i.grams).toBe(i.count * i.pack.grams);
    }
    expect(p.totalCents).toBe(p.weeks.reduce((s, w) => s + w.totalCents, 0));
  });

  it('tell a major Costco restock from weekly fresh food and Walmart fill-ins', () => {
    expect(p.weeks.map((w) => w.costcoTrip)).toEqual([true, false, true, false]);
    for (const w of p.weeks) {
      for (const i of w.items) {
        if (i.group === 'costco') expect(i.pack.store).toBe('costco');
        else expect(i.pack.store).toBe('walmart');
        if (i.group === 'fresh') expect(i.ingredient.fresh).toBe(true);
      }
      if (!w.costcoTrip) expect(w.items.some((i) => i.group === 'costco')).toBe(false);
    }
    expect(p.weeks[0]!.items.some((i) => i.group === 'fresh')).toBe(true);
    expect(p.weeks[0]!.items.some((i) => i.group === 'fillin')).toBe(true);
  });

  it('stock up first and need less later', () => {
    expect(p.weeks[0]!.totalCents).toBeGreaterThan(25000);
    for (const w of p.weeks.slice(1)) expect(w.totalCents).toBeLessThan(p.weeks[0]!.totalCents);
    expect(p.weeks[0]!.items.some((i) => i.neededLater > 0)).toBe(true);
  });

  it('empty out once the week’s list is bought, and leave later weeks alone', () => {
    let after = data;
    for (const store of ['costco', 'walmart'] as const) {
      const items = p.weeks[0]!.items.filter((i) => i.pack.store === store);
      after = buy(after, {
        store, lines: items.map((i) => line({
          description: i.ingredient.name, ingredientId: i.ingredient.id, packageId: i.pack.id, quantity: i.count, grams: i.grams, cents: i.cents,
          category: i.ingredient.category, location: i.ingredient.home,
        })),
      });
    }
    const next = expectCovered(after);
    expect(next.weeks[0]!.items).toHaveLength(0);
    expect(next.weeks.slice(1).map((w) => w.totalCents)).toEqual(p.weeks.slice(1).map((w) => w.totalCents));
  });

  it('skip food the household already has', () => {
    const item = p.weeks[0]!.items.find((i) => i.ingredient.id === 'olive_oil') ?? p.weeks[0]!.items.find((i) => i.ingredient.home === 'pantry')!;
    const stocked = addOnHand(data, buildCatalog(data), TODAY, { ingredientId: item.ingredient.id, grams: 50_000, location: 'pantry' });
    const next = project(stocked, buildCatalog(stocked), TODAY);
    expect(next.weeks.flatMap((w) => w.items).some((i) => i.ingredient.id === item.ingredient.id)).toBe(false);
    expect(next.totalCents).toBeLessThan(p.totalCents);
  });

  it('do not count food that has expired', () => {
    const id = p.weeks[0]!.items[0]!.ingredient.id;
    const old = addOnHand(data, buildCatalog(data), TODAY, { ingredientId: id, grams: 50_000, location: 'fridge', expires: addDays(TODAY, -1) });
    const next = project(old, buildCatalog(old), TODAY);
    expect(next.expiredLotIds).toHaveLength(1);
    expect(next.totalCents).toBe(p.totalCents);
  });

  it('respond to a price change', () => {
    const item = p.weeks[1]!.items[0]!;
    const dearer = { ...data, prices: { [item.pack.id]: { cents: item.pack.cents + 1, date: TODAY, source: 'manual' as const } } };
    expect(project(dearer, buildCatalog(dearer), TODAY).totalCents).toBeGreaterThan(p.totalCents);
  });

  it('add sales tax only when the household sets it', () => {
    const taxed = { ...data, settings: { ...data.settings, groceryTaxPct: 4 } };
    const next = project(taxed, buildCatalog(taxed), TODAY);
    expect(p.weeks[0]!.taxCents).toBe(0);
    expect(next.weeks[0]!.taxCents).toBe(Math.round(p.weeks[0]!.subtotalCents * 0.04));
  });
});

describe('storage and weekly limits', () => {
  it('buys less in bulk when the freezer is small', () => {
    const data = planned();
    const roomy = project(data, buildCatalog(data), TODAY);
    const tight = { ...data, settings: { ...data.settings, freezerLitres: 14 } };
    const small = project(tight, buildCatalog(tight), TODAY);
    expect(small.limitedByStorage.length).toBeGreaterThan(0);
    expect(small.weeks[0]!.litres.freezer).toBeLessThan(roomy.weeks[0]!.litres.freezer);
    expectCovered(tight);
  });

  it('holds bulk buying back when flexible weeks are off', () => {
    const data = planned();
    const strict = { ...data, settings: { ...data.settings, flexibleWeekly: false } };
    const open = project(data, buildCatalog(data), TODAY);
    const held = project(strict, buildCatalog(strict), TODAY);
    expect(open.weeks[0]!.totalCents).toBeGreaterThan(data.settings.weeklyMaxCents);
    expect(held.weeks[0]!.totalCents).toBeLessThan(open.weeks[0]!.totalCents);
    expect(held.limitedByWeeklyCap.length).toBeGreaterThan(0);
    expectCovered(strict);
  });
});

describe('Costco weeks', () => {
  it('repeat on the chosen rhythm and can be changed by hand', () => {
    let data = emptyData(TODAY);
    const week = (n: number) => addDays(TODAY, n * 7);
    expect([0, 1, 2, 3, 4].map((n) => isCostcoWeek(data, week(n)))).toEqual([true, false, true, false, true]);
    expect(isCostcoWeek(data, week(-2))).toBe(true);
    data = setCostcoWeek(data, week(1), true);
    expect(isCostcoWeek(data, week(1))).toBe(true);
    data.settings.costcoEveryWeeks = 4;
    expect([0, 2, 4].map((n) => isCostcoWeek(data, week(n)))).toEqual([true, false, true]);
    data.settings.stores.costco = false;
    expect(isCostcoWeek(data, week(0))).toBe(false);
  });

  it('do not send you back to Costco after this week’s trip is recorded', () => {
    const data = planned();
    const bought = confirmPurchase(data, buildCatalog(data), draft({ store: 'costco', lines: [line({ cents: 1499 })] }), TODAY, NOW);
    if (!bought.ok) throw new Error('refused');
    const p = project(bought.data, buildCatalog(bought.data), TODAY);
    expect(p.weeks[0]!.items.some((i) => i.group === 'costco')).toBe(false);
    expectCovered(bought.data);
  });

  it('work with only one store switched on', () => {
    for (const stores of [{ costco: true, walmart: false }, { costco: false, walmart: true }]) {
      const data = planned({ effort: 0.3, change: (d) => (d.settings.stores = stores) });
      const p = expectCovered(data);
      const list = p.weeks.flatMap((w) => w.items);
      if (!stores.costco) expect(list.every((i) => i.pack.store === 'walmart')).toBe(true);
      else expect(list.filter((i) => i.pack.store === 'costco').length).toBeGreaterThan(8);
    }
  });
});

describe('bulk advice', () => {
  const data = planned();
  const c = buildCatalog(data);
  const p = project(data, c, TODAY);
  const checks = bulkChecks(data, c, p);

  it('agrees with the shopping lists', () => {
    const listed = new Set(p.weeks.flatMap((w) => w.items).filter((i) => i.pack.bulk).map((i) => i.ingredient.id));
    expect(new Set(checks.filter((k) => k.verdict === 'buy').map((k) => k.ingredient.id))).toEqual(listed);
    expect(listed.size).toBeGreaterThan(2);
  });

  it('turns down cheaper bulk packages that would not be used in time', () => {
    for (const mode of ['economy', 'balanced', 'pantry'] as const) {
      const d = planned({ mode, seed: 2, effort: 0.5 });
      const cat = buildCatalog(d);
      const refused = bulkChecks(d, cat, project(d, cat, TODAY)).filter((k) => k.verdict === 'would-waste' || k.verdict === 'too-much');
      for (const k of refused) {
        expect(k.unitSaving).toBeGreaterThan(0);
        expect(k.usedShare).toBeLessThan(0.85);
      }
      expect(refused.length).toBeGreaterThan(0);
    }
  });

  it('keeps optional sale ideas out of the projected totals', () => {
    const ideas = saleIdeas(data, c, p);
    expect(ideas.length).toBeGreaterThan(0);
    for (const i of ideas) {
      expect(i.targetCents).toBeLessThan(i.pack.cents);
      expect(i.ingredient.bulkPriority).toBe(true);
    }
    expect(p.totalCents).toBe(p.weeks.reduce((s, w) => s + w.items.reduce((x, i) => x + i.cents, 0), 0));
  });

  it('applies a smaller package choice to one week only', () => {
    const item = p.weeks[0]!.items.find((i) => i.pack.bulk && i.neededLater > 0)!;
    const d = setSmallPack(data, p.weeks[0]!.weekStart, item.ingredient.id, true);
    const next = project(d, buildCatalog(d), TODAY);
    const now = next.weeks[0]!.items.find((i) => i.ingredient.id === item.ingredient.id)!;
    expect(now.grams).toBeLessThan(item.grams);
    expectCovered(d);
  });
});
