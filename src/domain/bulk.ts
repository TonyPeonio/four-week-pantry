import { shoppablePacks, type Catalog, type PricedPackage } from './catalog.ts';
import { addDays } from './dates.ts';
import type { Projection } from './shopping.ts';
import { homeLife } from './stock.ts';
import type { AppData, Ingredient, Location } from './types.ts';

export type BulkVerdict = 'buy' | 'stocked' | 'not-cheaper' | 'would-waste' | 'too-much' | 'no-room' | 'small-saving';

export interface BulkCheck {
  ingredient: Ingredient;
  bulk: PricedPackage;
  regular: PricedPackage;
  verdict: BulkVerdict;
  /** How much less a gram costs in bulk, from 0 to 1. Negative when bulk costs more. */
  unitSaving: number;
  /** Share of the bulk package likely to be eaten while it is still good. */
  usedShare: number;
  /** Weeks the package would last at the planned rate. */
  weeksOfFood: number;
  /** Saving after paying for whatever would not be eaten. */
  netCents: number;
  litres: number;
}

/** Below this, too much of a bulk package would be thrown away to call it a saving. */
export const MIN_USED_SHARE = 0.85;

/**
 * Explains, for each food the plan uses, whether the bulk package is worth it. "Buy" always matches the shopping
 * lists, because it is read from the same purchases.
 */
export function bulkChecks(data: AppData, catalog: Catalog, projection: Projection): BulkCheck[] {
  const { settings } = data;
  const checks: BulkCheck[] = [];
  const room = freeSpace(data, projection);
  for (const [id, demand] of projection.demand) {
    const ingredient = catalog.ingredients.get(id)!;
    const packs = shoppablePacks(catalog, id);
    const bulkPacks = packs.filter((p) => p.bulk);
    const regularPacks = packs.filter((p) => !p.bulk && !p.premium);
    if (!bulkPacks.length || !regularPacks.length) continue;
    const cheapest = (list: PricedPackage[]) => list.reduce((a, b) => (b.centsPerGram < a.centsPerGram ? b : a));
    const result = projection.results.get(id);
    const bought = result?.buys.find((b) => b.pack.bulk);
    const bulk = bought?.pack ?? cheapest(bulkPacks);
    const regular = cheapest(regularPacks);

    const needed = demand.reduce((sum, g) => sum + g, 0);
    const daily = needed / demand.length;
    const onHand = data.lots.reduce((sum, l) => sum + (l.ingredientId === id && l.expires >= projection.today ? l.grams : 0), 0);
    const keepDays = homeLife(ingredient);
    const useDays = Math.min(keepDays, settings.maxSupplyWeeks * 7);
    const canUse = Math.max(0, daily * useDays - onHand);
    const usedShare = Math.min(1, canUse / bulk.grams);
    const unitSaving = 1 - bulk.centsPerGram / regular.centsPerGram;
    const netCents = Math.round(Math.min(canUse, bulk.grams) * regular.centsPerGram - bulk.cents);
    const litres = (bulk.grams / 1000) * ingredient.litresPerKg;

    let verdict: BulkVerdict;
    if (bought) verdict = 'buy';
    else if (result && !result.buys.length) verdict = 'stocked';
    else if (unitSaving <= 0) verdict = 'not-cheaper';
    else if (usedShare < MIN_USED_SHARE) verdict = keepDays <= settings.maxSupplyWeeks * 7 ? 'would-waste' : 'too-much';
    else if (projection.limitedByStorage.includes(id) || litres > room[ingredient.home]) verdict = 'no-room';
    else verdict = 'small-saving';

    checks.push({
      ingredient, bulk, regular, verdict, unitSaving, usedShare, netCents, litres,
      weeksOfFood: daily > 0 ? bulk.grams / daily / 7 : Infinity,
    });
  }
  return checks.sort((a, b) =>
    Number(b.verdict === 'buy') - Number(a.verdict === 'buy')
    || Number(b.ingredient.bulkPriority ?? false) - Number(a.ingredient.bulkPriority ?? false)
    || b.netCents - a.netCents);
}

export function freeSpace(data: AppData, projection: Projection): Record<Location, number> {
  const { settings } = data;
  const used: Record<Location, number> = { pantry: 0, fridge: 0, freezer: 0 };
  for (const place of ['pantry', 'fridge', 'freezer'] as const) used[place] = Math.max(0, ...projection.weeks.map((w) => w.litres[place]));
  return {
    pantry: settings.pantryLitres - used.pantry, fridge: settings.fridgeLitres - used.fridge, freezer: settings.freezerLitres - used.freezer,
  };
}

export interface SaleIdea {
  ingredient: Ingredient;
  pack: PricedPackage;
  /** Worth picking up one extra at or below this price. */
  targetCents: number;
  savingCents: number;
  lastsUntil: string;
}

const SALE_DISCOUNT = 0.15;

/**
 * Foods worth one extra package if they happen to be on sale. The site cannot see store sales, so these are price
 * limits to watch for, and they are never part of a projected total.
 */
export function saleIdeas(data: AppData, catalog: Catalog, projection: Projection): SaleIdea[] {
  const room = freeSpace(data, projection);
  const ideas: (SaleIdea & { rank: number })[] = [];
  for (const [id, demand] of projection.demand) {
    const ingredient = catalog.ingredients.get(id)!;
    const life = homeLife(ingredient);
    if (!ingredient.bulkPriority || life < 60) continue;
    const packs = shoppablePacks(catalog, id).filter((p) => !p.premium);
    if (!packs.length) continue;
    const pack = packs.reduce((a, b) => (b.centsPerGram < a.centsPerGram ? b : a));
    const weekly = (demand.reduce((sum, g) => sum + g, 0) / demand.length) * 7;
    const left = projection.results.get(id)?.endGrams ?? 0;
    // Only what the household will finish in good time, on top of what the plan already leaves over.
    const weeksToFinish = (left + pack.grams) / weekly;
    if (weeksToFinish * 7 > Math.min(life, data.settings.maxSupplyWeeks * 7)) continue;
    if ((pack.grams / 1000) * ingredient.litresPerKg > room[ingredient.home]) continue;
    const targetCents = Math.floor((pack.cents * (1 - SALE_DISCOUNT)) / 10) * 10 - 1;
    ideas.push({
      ingredient, pack, targetCents, savingCents: pack.cents - targetCents, lastsUntil: addDays(projection.today, life), rank: weekly * pack.centsPerGram,
    });
  }
  return ideas.sort((a, b) => b.rank - a.rank).slice(0, 6);
}
