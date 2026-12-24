import { recipeItems, recipeKcal, shoppablePacks, usualCentsPerGram, type Catalog, type Item, type PricedPackage } from './catalog.ts';
import { addDays, daysBetween, weekOf } from './dates.ts';
import { portionFor } from './nutrition.ts';
import { simulateStock, type StockLot, type StockResult, type StockRules, type Trip } from './stock.ts';
import { SLOTS, type AppData, type Ingredient, type Location, type Member, type Recipe, type Slot } from './types.ts';

export type ShoppingGroup = 'costco' | 'fresh' | 'fillin';

export interface ShoppingItem {
  /** Same key for the same package in the same week, so ticks survive a recalculation. */
  key: string;
  weekStart: string;
  group: ShoppingGroup;
  ingredient: Ingredient;
  pack: PricedPackage;
  count: number;
  grams: number;
  cents: number;
  neededNow: number;
  neededLater: number;
  expires: string;
}

export interface WeekProjection {
  weekStart: string;
  /** 0 is the current week. */
  index: number;
  /** First day still ahead in this week. */
  from: string;
  hasPlan: boolean;
  costcoTrip: boolean;
  items: ShoppingItem[];
  subtotalCents: number;
  taxCents: number;
  totalCents: number;
  eatenCents: number;
  wasteCents: number;
  litres: Record<Location, number>;
}

export interface Projection {
  today: string;
  weeks: WeekProjection[];
  /** Still to be spent across every planned week. */
  totalCents: number;
  wasteCents: number;
  endValueCents: number;
  endUsefulCents: number;
  fromStockCents: number;
  /** Foods bought in smaller amounts because storage would overflow. */
  limitedByStorage: string[];
  /** Foods bought in smaller amounts because weekly spending is held to a fixed limit. */
  limitedByWeeklyCap: string[];
  /** Pantry items past their use-by date. They are not counted as food for meals. */
  expiredLotIds: string[];
  results: Map<string, StockResult>;
  demand: Map<string, Float64Array>;
}

/** Whether a week has a major Costco trip: set by hand, or counted from the anchor week. */
export function isCostcoWeek(data: Pick<AppData, 'settings' | 'costcoWeeks'>, weekStart: string): boolean {
  const { settings } = data;
  if (!settings.stores.costco) return false;
  if (!settings.stores.walmart) return true;
  const chosen = data.costcoWeeks[weekStart];
  if (chosen !== undefined) return chosen;
  const weeks = Math.round(daysBetween(weekOf(settings.costcoAnchor, settings.weekStart), weekStart) / 7);
  const every = Math.max(1, settings.costcoEveryWeeks);
  return ((weeks % every) + every) % every === 0;
}

export const mealKey = (date: string, slot: Slot) => `${date}|${slot}`;
export const loggedMeals = (data: Pick<AppData, 'foodLogs'>) => new Set(data.foodLogs.map((l) => mealKey(l.date, l.slot)));

/** Standard servings each person gets of a recipe. */
export function portionsFor(members: readonly Member[], slot: Slot, kcalPerServing: number): Record<string, number> {
  return Object.fromEntries(members.map((m) => [m.id, portionFor(m, slot, kcalPerServing)]));
}

/** Grams to take from the pantry, as purchased, for a number of standard servings. */
export function purchasedGrams(catalog: Catalog, items: readonly Item[], servings: number): Map<string, number> {
  const grams = new Map<string, number>();
  for (const item of items) {
    const edible = catalog.ingredients.get(item.id)?.edible ?? 1;
    grams.set(item.id, (grams.get(item.id) ?? 0) + (item.grams * servings) / edible);
  }
  return grams;
}

export function householdServings(members: readonly Member[], slot: Slot, recipe: Recipe, items: Item[]): number {
  const kcal = recipeKcal(recipe, items);
  return members.reduce((sum, m) => sum + portionFor(m, slot, kcal), 0);
}

type ProjectInput = Pick<
  AppData, 'settings' | 'members' | 'days' | 'lots' | 'foodLogs' | 'purchases' | 'costcoWeeks' | 'smallPacks'
>;

const MIN_WEEKS = 4;
const MAX_WEEKS = 6;

/** Last planned week, counted from the current one; -1 when nothing is planned from today on. */
function lastPlannedWeek(data: ProjectInput, today: string, thisWeek: string): number {
  let last = -1;
  const logged = loggedMeals(data);
  for (const [date, day] of Object.entries(data.days)) {
    if (date < today) continue;
    const open = SLOTS.some((s) => day[s]?.recipeId && day[s]!.status === 'planned' && !logged.has(mealKey(date, s)));
    if (open) last = Math.max(last, Math.floor(daysBetween(thisWeek, date) / 7));
  }
  return Math.min(last, MAX_WEEKS - 1);
}

export function project(data: ProjectInput, catalog: Catalog, today: string): Projection {
  const { settings, members } = data;
  const thisWeek = weekOf(today, settings.weekStart);
  const lastWeek = lastPlannedWeek(data, today, thisWeek);
  const horizon = lastWeek < 0 ? 0 : daysBetween(today, addDays(thisWeek, (lastWeek + 1) * 7));
  const logged = loggedMeals(data);

  // Food needed each day.
  const demand = new Map<string, Float64Array>();
  const weekHasPlan = new Array<boolean>(MAX_WEEKS).fill(false);
  for (let d = 0; d < horizon; d++) {
    const date = addDays(today, d);
    const day = data.days[date];
    if (!day) continue;
    for (const slot of SLOTS) {
      const meal = day[slot];
      if (!meal?.recipeId || meal.status !== 'planned' || logged.has(mealKey(date, slot))) continue;
      const recipe = catalog.recipes.get(meal.recipeId);
      if (!recipe) continue;
      weekHasPlan[Math.floor(daysBetween(thisWeek, date) / 7)] = true;
      const items = recipeItems(recipe, settings, meal.subs);
      for (const [id, grams] of purchasedGrams(catalog, items, householdServings(members, slot, recipe, items))) {
        let row = demand.get(id);
        if (!row) demand.set(id, (row = new Float64Array(horizon)));
        row[d]! += grams;
      }
    }
  }

  // One trip at the start of each planned week; this week's is today.
  const costcoDone = data.purchases.some((p) => p.store === 'costco' && weekOf(p.date, settings.weekStart) === thisWeek);
  const trips: (Trip & { week: number })[] = [];
  for (let w = 0; w <= lastWeek; w++) {
    if (!weekHasPlan[w]) continue;
    const weekStart = addDays(thisWeek, w * 7);
    trips.push({
      week: w,
      day: Math.max(0, daysBetween(today, weekStart)),
      costco: isCostcoWeek(data, weekStart) && !(w === 0 && costcoDone && settings.stores.walmart),
      walmart: settings.stores.walmart,
    });
  }

  const lotsOf = new Map<string, StockLot[]>();
  const expiredLotIds: string[] = [];
  for (const lot of data.lots) {
    if (lot.grams <= 0) continue;
    const expires = daysBetween(today, lot.expires);
    if (expires < 0) {
      expiredLotIds.push(lot.id);
      continue;
    }
    const list = lotsOf.get(lot.ingredientId);
    const entry = { grams: lot.grams, expires, centsPerGram: lot.centsPerGram, location: lot.location };
    if (list) list.push(entry);
    else lotsOf.set(lot.ingredientId, [entry]);
  }

  const ids = new Set([...demand.keys(), ...lotsOf.keys()]);
  const none = new Float64Array(horizon);
  const smallTrips = new Map<string, Set<number>>();
  trips.forEach((trip, t) => {
    for (const id of data.smallPacks[addDays(thisWeek, trip.week * 7)] ?? []) {
      const set = smallTrips.get(id) ?? new Set<number>();
      smallTrips.set(id, set.add(t));
    }
  });
  const run = (id: string, thisWeekOnly: boolean): StockResult => {
    const small = smallTrips.get(id);
    const rules: StockRules = {
      mode: settings.mode, maxSupplyDays: settings.maxSupplyWeeks * 7, thisWeekOnly, ...(small ? { smallPackTrips: small } : {}),
    };
    return simulateStock(
      catalog.ingredients.get(id)!, demand.get(id) ?? none, lotsOf.get(id) ?? [], trips, shoppablePacks(catalog, id),
      usualCentsPerGram(catalog, id), rules,
    );
  };
  const results = new Map<string, StockResult>();
  for (const id of ids) if (catalog.ingredients.has(id)) results.set(id, run(id, false));

  const limitedByStorage = fitStorage(results, run, settings, trips.length, catalog);
  const limitedByWeeklyCap = settings.flexibleWeekly ? [] : fitWeeklyCap(data, results, run, trips, thisWeek, limitedByStorage);

  const count = Math.max(MIN_WEEKS, lastWeek + 1);
  const weeks: WeekProjection[] = Array.from({ length: count }, (_, index) => {
    const weekStart = addDays(thisWeek, index * 7);
    const t = trips.findIndex((trip) => trip.week === index);
    const items: ShoppingItem[] = [];
    const litres: Record<Location, number> = { pantry: 0, fridge: 0, freezer: 0 };
    let eatenCents = 0;
    let wasteCents = 0;
    if (t >= 0) {
      for (const [id, result] of results) {
        eatenCents += result.eaten[t]!;
        wasteCents += result.waste[t]!;
        for (const row of result.litres) litres[row.location] += row.byTrip[t]!;
        for (const buy of result.buys) {
          if (buy.trip !== t) continue;
          const ingredient = catalog.ingredients.get(id)!;
          items.push({
            key: `${weekStart}|${buy.pack.id}`,
            weekStart,
            group: buy.pack.store === 'costco' ? 'costco' : ingredient.fresh ? 'fresh' : 'fillin',
            ingredient,
            pack: buy.pack,
            count: buy.count,
            grams: buy.grams,
            cents: buy.cents,
            neededNow: buy.neededNow,
            neededLater: buy.neededLater,
            expires: addDays(today, buy.expires),
          });
        }
      }
    }
    items.sort((a, b) => a.ingredient.category.localeCompare(b.ingredient.category) || a.ingredient.name.localeCompare(b.ingredient.name));
    const subtotalCents = items.reduce((sum, i) => sum + i.cents, 0);
    const taxCents = Math.round((subtotalCents * settings.groceryTaxPct) / 100);
    return {
      weekStart, index, from: index === 0 ? today : weekStart, hasPlan: weekHasPlan[index]!,
      costcoTrip: t >= 0 ? trips[t]!.costco : isCostcoWeek(data, weekStart),
      items, subtotalCents, taxCents, totalCents: subtotalCents + taxCents,
      eatenCents: Math.round(eatenCents), wasteCents: Math.round(wasteCents), litres,
    };
  });

  const all = [...results.values()];
  return {
    today, weeks,
    totalCents: weeks.reduce((sum, w) => sum + w.totalCents, 0),
    wasteCents: weeks.reduce((sum, w) => sum + w.wasteCents, 0),
    endValueCents: Math.round(all.reduce((sum, r) => sum + r.endCents, 0)),
    endUsefulCents: Math.round(all.reduce((sum, r) => sum + r.endUsefulCents, 0)),
    fromStockCents: Math.round(all.reduce((sum, r) => sum + r.fromStockCents, 0)),
    limitedByStorage: [...limitedByStorage], limitedByWeeklyCap, expiredLotIds, results, demand,
  };
}

type Run = (id: string, thisWeekOnly: boolean) => StockResult;

/** Shrinks stock-up purchases, biggest space-taker first, until everything fits where it has to go. */
function fitStorage(results: Map<string, StockResult>, run: Run, settings: AppData['settings'], trips: number, catalog: Catalog): Set<string> {
  const limited = new Set<string>();
  const tried = new Set<string>();
  const capacity: Record<Location, number> = {
    freezer: settings.freezerLitres, fridge: settings.fridgeLitres, pantry: settings.pantryLitres,
  };
  for (const place of ['freezer', 'fridge', 'pantry'] as const) {
    for (let t = 0; t < trips; t++) {
      for (;;) {
        let used = 0;
        let worst: { id: string; litres: number } | null = null;
        for (const [id, result] of results) {
          const row = result.litres.find((l) => l.location === place);
          if (row) used += row.byTrip[t]!;
          if (tried.has(id) || catalog.ingredients.get(id)!.home !== place) continue;
          const extra = result.buys
            .filter((b) => b.trip <= t)
            .reduce((sum, b) => sum + ((b.grams - b.neededNow) / 1000) * catalog.ingredients.get(id)!.litresPerKg, 0);
          if (extra > 0.05 && (!worst || extra > worst.litres)) worst = { id, litres: extra };
        }
        if (used <= capacity[place] || !worst) break;
        tried.add(worst.id);
        const smaller = run(worst.id, true);
        const spaceAt = (r: StockResult) => r.litres.reduce((sum, l) => sum + (l.location === place ? l.byTrip[t]! : 0), 0);
        if (spaceAt(smaller) < spaceAt(results.get(worst.id)!)) {
          results.set(worst.id, smaller);
          limited.add(worst.id);
        }
      }
    }
  }
  return limited;
}

/** With flexible weeks switched off, drops stock-up extras until each week is inside the weekly limit if it can be. */
function fitWeeklyCap(
  data: ProjectInput, results: Map<string, StockResult>, run: Run, trips: readonly (Trip & { week: number })[], thisWeek: string, limited: Set<string>,
): string[] {
  const capped: string[] = [];
  const tax = 1 + data.settings.groceryTaxPct / 100;
  for (let t = 0; t < trips.length; t++) {
    const weekStart = addDays(thisWeek, trips[t]!.week * 7);
    const spent = data.purchases
      .filter((p) => weekOf(p.date, data.settings.weekStart) === weekStart)
      .reduce((sum, p) => sum + p.lines.reduce((s, l) => s + (l.category === 'nonfood' ? 0 : l.cents), 0), 0);
    const tried = new Set(limited);
    for (;;) {
      const total = spent + [...results.values()].reduce((sum, r) => sum + r.checkout[t]!, 0) * tax;
      if (total <= data.settings.weeklyMaxCents) break;
      let best: { id: string; result: StockResult; saved: number } | null = null;
      for (const [id, result] of results) {
        if (tried.has(id) || !result.checkout[t]) continue;
        const smaller = run(id, true);
        const saved = result.checkout[t]! - smaller.checkout[t]!;
        if (saved > 0 && (!best || saved > best.saved)) best = { id, result: smaller, saved };
      }
      if (!best) break;
      tried.add(best.id);
      capped.push(best.id);
      results.set(best.id, best.result);
    }
  }
  return capped;
}
