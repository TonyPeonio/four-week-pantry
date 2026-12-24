import { buildCatalog } from './catalog.ts';
import { applyPlan, confirmPurchase, logMeal, newId, setMeal, takeFromLot, type Draft } from './commands.ts';
import { addDays, weekday } from './dates.ts';
import { emptyData } from './defaults.ts';
import { generatePlan, randomFrom } from './planner.ts';
import { project } from './shopping.ts';
import { SLOTS, type AppData, type StoreId } from './types.ts';

/**
 * A made-up household with three weeks of history, for looking around. It is produced by running the real planner,
 * shopping lists and purchase records week by week, so everything adds up the way a real household's would.
 */
export function buildDemo(today: string, seed = 7): AppData {
  const random = randomFrom(seed);
  // The current week began two days ago, so it has both eaten and upcoming meals.
  const thisWeek = addDays(today, -2);
  const start = addDays(thisWeek, -21);
  let data: AppData = { ...emptyData(start), onboarded: true, demo: true };
  data.settings.weekStart = weekday(start);
  data.members = data.members.map((m, i) => ({ ...m, name: ['Alex', 'Sam', 'Riley'][i]! }));

  const stamp = (date: string, time: string) => `${date}T${time}:00.000Z`;
  const first = { start, days: 28, seed, effort: 0.7 };
  data = applyPlan(data, generatePlan(data, buildCatalog(data), start, first), first, start);
  data = setMeal(data, addDays(start, 5), 'dinner', { status: 'out' });
  data = setMeal(data, addDays(start, 15), 'dinner', { status: 'out' });

  for (let w = 0; w < 4; w++) {
    const weekStart = addDays(start, w * 7);
    const list = project(data, buildCatalog(data), weekStart).weeks[0]!;
    for (const store of ['costco', 'walmart'] as StoreId[]) {
      const items = list.items.filter((i) => i.pack.store === store);
      if (!items.length) continue;
      const draft: Draft = {
        id: newId('buy'), date: weekStart, store, taxCents: 0, discountCents: 0, source: 'list', receiptNumber: '', photoHash: '',
        lines: items.map((i) => ({
          id: newId('line'), description: i.ingredient.name, ingredientId: i.ingredient.id, packageId: i.pack.id, quantity: i.count, grams: i.grams,
          // Shelf prices wander a little from the estimates.
          cents: Math.round(i.cents * (0.97 + random() * 0.09)), category: i.ingredient.category, location: i.ingredient.home,
        })),
      };
      const done = confirmPurchase(data, buildCatalog(data), draft, weekStart, stamp(weekStart, store === 'costco' ? '17:00' : '18:30'));
      if (done.ok) data = done.data;
    }
    const catalog = buildCatalog(data);
    for (let d = 0; d < 7; d++) {
      const date = addDays(weekStart, d);
      if (date >= today) break;
      for (const slot of SLOTS) data = logMeal(data, catalog, date, slot, date, stamp(date, '20:00'));
    }
    if (w === 1) {
      const wilted = data.lots.find((l) => l.grams > 0 && l.location === 'fridge' && catalog.ingredients.get(l.ingredientId)?.fresh);
      if (wilted) data = takeFromLot(data, wilted.id, Math.min(wilted.grams, 180), 'waste', addDays(weekStart, 6));
    }
  }
  data = logMeal(data, buildCatalog(data), today, 'breakfast', today, stamp(today, '08:00'));

  const next = { start: addDays(thisWeek, 7), days: 21, seed: seed + 1, effort: 0.7 };
  data = applyPlan(data, generatePlan(data, buildCatalog(data), today, next), next, today);
  return data;
}
