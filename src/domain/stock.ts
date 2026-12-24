import type { PricedPackage } from './catalog.ts';
import type { Ingredient, Location, Mode } from './types.ts';

/**
 * Follows one ingredient through the coming weeks: what is eaten each day, what spoils, and what to buy on each trip.
 * The planner, the shopping lists, the budget projection and the savings ideas all use this one simulation, so the
 * numbers on every page agree. Days are counted from today (day 0).
 */

export interface Trip {
  day: number;
  /** Stores visited on this trip. */
  costco: boolean;
  walmart: boolean;
}

export interface StockLot { grams: number; expires: number; centsPerGram: number; location: Location }

export interface StockRules {
  mode: Mode;
  maxSupplyDays: number;
  /** Buy only what the coming week needs, because storage is full or the week is at its spending limit. */
  thisWeekOnly?: boolean;
  /** Trip numbers where the household asked for the smallest package. */
  smallPackTrips?: ReadonlySet<number>;
}

export interface Buy {
  trip: number;
  pack: PricedPackage;
  count: number;
  grams: number;
  cents: number;
  /** Grams that will be eaten before the next trip. */
  neededNow: number;
  /** Grams expected to be eaten in later planned weeks. */
  neededLater: number;
  /** Last day (counted from today) this purchase keeps. */
  expires: number;
}

export interface StockResult {
  buys: Buy[];
  /** By trip: checkout cost, value of food eaten, value of food that spoils. */
  checkout: number[];
  eaten: number[];
  waste: number[];
  wasteGrams: number;
  /** Food left at the end of the plan. */
  endGrams: number;
  endCents: number;
  /** The part of the leftover that is likely to be eaten in the weeks after the plan. */
  endUsefulCents: number;
  /** Value taken from food that was already at home today. */
  fromStockCents: number;
  /** Litres taken up right after each trip. */
  litres: { location: Location; byTrip: number[] }[];
}

interface Choice { score: number; pack: PricedPackage; count: number }

/** Extra weight on cash tied up in food not needed this week. */
const HOLDING_COST: Record<Mode, number> = { economy: 0.05, balanced: 0.08, premium: 0.05, pantry: 0.2 };
/** A bulk pack must save at least this much, after waste, before it is worth recommending. */
const MEANINGFUL_CENTS = 75;
const MEANINGFUL_SHARE = 0.05;
/** Leftovers with less than this many days left are at risk of being thrown out. */
const PERISHABLE_DAYS = 45;
const EPS = 0.5;

const available = (pack: PricedPackage, trip: Trip) =>
  pack.store === 'costco' ? trip.costco : pack.store === 'walmart' ? trip.walmart : true;

/** Days a purchase keeps in the place this food normally lives. Every food in the catalog keeps at least a week. */
export const homeLife = (ingredient: Ingredient) => ingredient.life[ingredient.home] ?? 7;

export function simulateStock(
  ingredient: Ingredient,
  demand: Float64Array,
  startLots: readonly StockLot[],
  trips: readonly Trip[],
  packs: readonly PricedPackage[],
  usualPrice: number,
  rules: StockRules,
): StockResult {
  const horizon = demand.length;
  const tripCount = trips.length;
  const result: StockResult = {
    buys: [], checkout: new Array(tripCount).fill(0), eaten: new Array(tripCount).fill(0), waste: new Array(tripCount).fill(0),
    wasteGrams: 0, endGrams: 0, endCents: 0, endUsefulCents: 0, fromStockCents: 0, litres: [],
  };
  const lots = startLots.filter((l) => l.grams > 0).map((l) => ({ ...l, old: true }));
  lots.sort((a, b) => a.expires - b.expires);

  let total = 0;
  for (let d = 0; d < horizon; d++) total += demand[d]!;
  const dailyUse = horizon ? total / horizon : 0;
  // One planned week says less about future habits than four.
  const confidence = horizon >= 21 ? 0.8 : 0.5;
  const life = homeLife(ingredient);
  const premiumFirst = rules.mode === 'premium';

  const litreRows = new Map<Location, number[]>();
  const noteLitres = (trip: number) => {
    for (const lot of lots) {
      if (lot.grams <= 0) continue;
      let row = litreRows.get(lot.location);
      if (!row) litreRows.set(lot.location, (row = new Array(tripCount).fill(0)));
      row[trip]! += (lot.grams / 1000) * ingredient.litresPerKg;
    }
  };

  const live = (from: number, to: number, trip: number) => {
    for (let d = from; d < to; d++) {
      for (const lot of lots) {
        if (lot.grams > 0 && lot.expires < d) {
          result.waste[trip]! += lot.grams * lot.centsPerGram;
          result.wasteGrams += lot.grams;
          lot.grams = 0;
        }
      }
      let need = demand[d]!;
      for (const lot of lots) {
        if (need <= 0) break;
        if (lot.grams <= 0) continue;
        const take = Math.min(need, lot.grams);
        lot.grams -= take;
        need -= take;
        result.eaten[trip]! += take * lot.centsPerGram;
        if (lot.old) result.fromStockCents += take * lot.centsPerGram;
      }
    }
  };

  // Before the first trip, only food already at home is available.
  const firstDay = tripCount ? trips[0]!.day : horizon;
  if (tripCount) live(0, firstDay, 0);

  const windowEnd = (t: number) => (t + 1 < tripCount ? trips[t + 1]!.day : horizon);
  const shortBy = new Float64Array(horizon);

  for (let t = 0; t < tripCount; t++) {
    const trip = trips[t]!;
    const end = windowEnd(t);

    if (total > 0) {
      // What would run out, day by day, if nothing were bought from here on?
      const left = lots.map((l) => l.grams);
      let now = 0;
      let later = 0;
      for (let d = trip.day; d < horizon; d++) {
        let need = demand[d]!;
        for (let i = 0; i < lots.length && need > 0; i++) {
          if (left[i]! <= 0 || lots[i]!.expires < d) continue;
          const take = Math.min(need, left[i]!);
          left[i]! -= take;
          need -= take;
        }
        shortBy[d] = need;
        if (d < end) now += need;
        else later += need;
      }

      if (now > EPS || (later > EPS && trip.costco)) {
        const buy = choosePurchase(t, now > EPS ? now : 0);
        if (buy) {
          result.buys.push(buy);
          result.checkout[t]! += buy.cents;
          lots.push({
            grams: buy.grams, expires: buy.expires, centsPerGram: buy.cents / buy.grams, location: ingredient.home, old: false,
          });
          lots.sort((a, b) => a.expires - b.expires);
        }
      }
    }
    noteLitres(t);
    live(trip.day, end, t);
  }

  // What is left when the plan ends.
  let left = 0;
  for (const lot of lots) {
    if (lot.grams <= 0) continue;
    if (lot.expires < horizon) {
      if (tripCount) result.waste[tripCount - 1]! += lot.grams * lot.centsPerGram;
      result.wasteGrams += lot.grams;
      continue;
    }
    result.endGrams += lot.grams;
    result.endCents += lot.grams * lot.centsPerGram;
    const daysLeft = Math.min(lot.expires, rules.maxSupplyDays) - horizon;
    const useful = Math.min(lot.grams, Math.max(0, dailyUse * daysLeft * confidence - left));
    left += useful;
    result.endUsefulCents += useful * lot.centsPerGram;
    if (lot.expires - horizon < PERISHABLE_DAYS && tripCount) {
      const atRisk = lot.grams - useful;
      result.waste[tripCount - 1]! += atRisk * lot.centsPerGram;
      result.wasteGrams += atRisk;
      result.endGrams -= atRisk;
      result.endCents -= atRisk * lot.centsPerGram;
    }
  }
  result.litres = [...litreRows].map(([location, byTrip]) => ({ location, byTrip }));
  return result;

  function choosePurchase(t: number, now: number): Buy | null {
    const trip = trips[t]!;
    const end = windowEnd(t);
    let pool = packs.filter((p) => available(p, trip));
    if (!pool.length) {
      if (now <= 0) return null;
      pool = packs.slice();
    }
    if (!pool.length) return null;
    if (premiumFirst && pool.some((p) => p.premium)) pool = pool.filter((p) => p.premium);
    const small = rules.smallPackTrips?.has(t) ?? false;
    if (small) {
      if (now <= 0) return null;
      pool = [pool.reduce((a, b) => (b.grams < a.grams ? b : a))];
    }

    // Food bought today covers shortages only until it expires. It always covers the coming week.
    const lastDay = Math.max(trip.day + life, end - 1);
    const needBy: number[] = [];
    let running = 0;
    let d = trip.day;
    for (let u = t; u < tripCount; u++) {
      for (const stop = windowEnd(u); d < stop; d++) if (d <= lastDay) running += shortBy[d]!;
      needBy.push(running);
      if (small || rules.thisWeekOnly) break;
    }
    const usable = running;
    if (usable <= EPS) return null;

    const daysAfter = Math.max(0, Math.min(trip.day + life, trip.day + rules.maxSupplyDays) - horizon);
    const usefulAfter = small || rules.thisWeekOnly ? 0 : dailyUse * daysAfter * confidence;
    const holding = HOLDING_COST[rules.mode];

    let best = null as Choice | null;
    let bestPlain = null as Choice | null;
    for (const pack of pool) {
      let last = 0;
      for (const need of needBy) {
        if (need <= EPS) continue;
        const count = Math.ceil((need - EPS) / pack.grams);
        if (count === last || count < 1) continue;
        last = count;
        const grams = count * pack.grams;
        const cents = count * pack.cents;
        const later = Math.max(0, Math.min(grams, usable) - now);
        const after = Math.min(Math.max(0, grams - Math.max(usable, now)), usefulAfter);
        // Food that is never eaten earns no credit, so a cheap unit price cannot excuse waste.
        const credit = usualPrice * (0.97 * later + 0.85 * after);
        const score = cents - credit + holding * pack.centsPerGram * Math.max(0, grams - now);
        if (!best || score < best.score) best = { score, pack, count };
        if (!pack.bulk && (!bestPlain || score < bestPlain.score)) bestPlain = { score, pack, count };
      }
    }
    if (!best) return null;
    if (best.pack.bulk && bestPlain) {
      const saving = bestPlain.score - best.score;
      if (saving < Math.max(MEANINGFUL_CENTS, MEANINGFUL_SHARE * bestPlain.count * bestPlain.pack.cents)) best = bestPlain;
    }
    // Nothing runs out this week: only stock up when it clearly pays.
    if (now <= 0 && best.score > -MEANINGFUL_CENTS) return null;

    const grams = best.count * best.pack.grams;
    return {
      trip: t, pack: best.pack, count: best.count, grams, cents: best.count * best.pack.cents,
      neededNow: Math.min(now, grams), neededLater: Math.max(0, Math.min(grams, usable) - now), expires: trip.day + life,
    };
  }
}
