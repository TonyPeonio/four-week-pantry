import type { Catalog } from './catalog.ts';
import { addDays, daysBetween, shortDate, weekOf } from './dates.ts';
import type { Projection } from './shopping.ts';
import type { AppData, Category, Purchase, StoreId } from './types.ts';

/**
 * The rolling budget. A window is always one week plus the three before it, so nothing resets when a month begins.
 * Actual spending comes only from confirmed purchases; projected spending comes only from shopping lists.
 */

export const formatMoney = (cents: number, digits = 2) => {
  const value = Math.abs(cents) / 100;
  const text = value.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return `${cents < 0 && Number(text.replace(/,/g, '')) !== 0 ? '−' : ''}$${text}`;
};
export const dollars = (cents: number) => formatMoney(cents, 0);

const sumLines = (p: Pick<Purchase, 'lines'>, foodOnly: boolean) =>
  p.lines.reduce((sum, l) => sum + (foodOnly && l.category === 'nonfood' ? 0 : l.cents), 0);

/** Everything on the receipt, household supplies included. */
export const receiptTotal = (p: Pick<Purchase, 'lines' | 'taxCents' | 'discountCents'>) =>
  sumLines(p, false) + p.taxCents - p.discountCents;

/** The grocery part of a receipt, with its fair share of tax and discounts. */
export function groceryTotal(p: Pick<Purchase, 'lines' | 'taxCents' | 'discountCents'>): number {
  const all = sumLines(p, false);
  if (all === 0) return 0;
  const food = sumLines(p, true);
  return food === all ? receiptTotal(p) : Math.round((receiptTotal(p) * food) / all);
}

export interface WeekMoney {
  weekStart: string;
  /** 0 is the current week, negative is the past. */
  index: number;
  actualCents: number;
  /** Still on the shopping list for this week. */
  projectedCents: number;
  totalCents: number;
  hasPlan: boolean;
  /** Before the household started recording purchases. */
  untracked: boolean;
  byStore: Record<StoreId, number>;
  projectedByStore: Record<StoreId, number>;
  eatenCents: number;
  projectedEatenCents: number;
  wasteCents: number;
  projectedWasteCents: number;
  /** Total of this week and the three before it, projections included. */
  rollingCents: number;
}

export type BudgetStatus = 'within' | 'stretch' | 'over';

export interface BudgetView {
  /** Three past weeks, the current one, and the weeks ahead. */
  weeks: WeekMoney[];
  current: WeekMoney;
  rolling: {
    /** Confirmed spending in the current week and the three before it. */
    actualCents: number;
    /** The same window once this week's shopping list is bought. */
    projectedCents: number;
    trackedWeeks: number;
    averageCents: number;
    remainingCents: number;
    remainingUpperCents: number;
    status: BudgetStatus;
  };
  /** This week and the next three: what is already spent plus what is still to buy. */
  ahead: {
    actualCents: number;
    projectedCents: number;
    totalCents: number;
    plannedWeeks: number;
    status: BudgetStatus;
  };
  /** The heaviest four-week window that includes any week ahead. */
  peak: { weekStart: string; cents: number; status: BudgetStatus };
  annual: { paceCents: number; yearToDateCents: number; status: 'below' | 'within' | 'above' };
  byStore: Record<StoreId, number>;
  byCategory: { category: Category; cents: number }[];
  inventoryCents: number;
  /** Value of food on hand that was bought inside the current window. */
  onHandFromWindowCents: number;
}

export const statusOf = (cents: number, settings: AppData['settings']): BudgetStatus =>
  cents <= settings.fourWeekTargetCents ? 'within' : cents <= settings.fourWeekUpperCents ? 'stretch' : 'over';

const noStores = (): Record<StoreId, number> => ({ costco: 0, walmart: 0, other: 0 });

export function firstTrackedWeek(data: AppData): string {
  const start = data.purchases.reduce((min, p) => (p.date < min ? p.date : min), data.createdOn);
  return weekOf(start, data.settings.weekStart);
}

export function budgetView(data: AppData, projection: Projection, today: string): BudgetView {
  const { settings } = data;
  const thisWeek = weekOf(today, settings.weekStart);
  const tracked = firstTrackedWeek(data);

  const spent = new Map<string, WeekMoney['byStore']>();
  for (const p of data.purchases) {
    const week = weekOf(p.date, settings.weekStart);
    const stores = spent.get(week) ?? noStores();
    stores[p.store] += groceryTotal(p);
    spent.set(week, stores);
  }
  const moved = new Map<string, { eaten: number; waste: number }>();
  const note = (date: string, kind: 'eaten' | 'waste', cents: number) => {
    const week = weekOf(date, settings.weekStart);
    const row = moved.get(week) ?? { eaten: 0, waste: 0 };
    row[kind] += cents;
    moved.set(week, row);
  };
  for (const e of data.events) {
    if (e.type === 'eaten' || e.type === 'used') note(e.date, 'eaten', e.cents);
    if (e.type === 'waste') note(e.date, 'waste', e.cents);
  }
  for (const log of data.foodLogs) for (const u of log.untracked) note(log.date, 'eaten', u.cents);

  const actualIn = (weekStart: string) => {
    const s = spent.get(weekStart);
    return s ? s.costco + s.walmart + s.other : 0;
  };

  const totals = new Map<string, number>();
  const weeks: WeekMoney[] = [];
  // Six weeks back, so every past window shown on the chart is complete.
  for (let index = -6; index < projection.weeks.length; index++) {
    const weekStart = addDays(thisWeek, index * 7);
    const plan = index >= 0 ? projection.weeks[index] : undefined;
    const projectedByStore = noStores();
    for (const item of plan?.items ?? []) projectedByStore[item.pack.store] += item.cents;
    const actualCents = actualIn(weekStart);
    const projectedCents = plan?.totalCents ?? 0;
    totals.set(weekStart, actualCents + projectedCents);
    if (index < -3) continue;
    const m = moved.get(weekStart);
    weeks.push({
      weekStart, index, actualCents, projectedCents,
      totalCents: actualCents + projectedCents,
      hasPlan: plan?.hasPlan ?? false,
      untracked: weekStart < tracked,
      byStore: spent.get(weekStart) ?? noStores(),
      projectedByStore,
      eatenCents: Math.round(m?.eaten ?? 0),
      projectedEatenCents: plan?.eatenCents ?? 0,
      wasteCents: Math.round(m?.waste ?? 0),
      projectedWasteCents: plan?.wasteCents ?? 0,
      rollingCents: [0, 1, 2, 3].reduce((sum, back) => sum + (totals.get(addDays(weekStart, -7 * back)) ?? 0), 0),
    });
  }
  const current = weeks.find((w) => w.index === 0)!;
  const past = weeks.filter((w) => w.index <= 0);
  const rollingActual = past.reduce((sum, w) => sum + w.actualCents, 0);
  const trackedWeeks = Math.min(4, Math.max(1, Math.floor(daysBetween(tracked, thisWeek) / 7) + 1));
  const averageCents = Math.round(rollingActual / trackedWeeks);
  const rollingProjected = rollingActual + current.projectedCents;

  const ahead = weeks.filter((w) => w.index >= 0 && w.index <= 3);
  const aheadProjected = ahead.reduce((sum, w) => sum + w.projectedCents, 0);
  const aheadTotal = current.actualCents + aheadProjected;

  const peakWeek = weeks.filter((w) => w.index >= 0).reduce((a, b) => (b.rollingCents > a.rollingCents ? b : a));

  const windowStart = addDays(thisWeek, -21);
  const inWindow = data.purchases.filter((p) => p.date >= windowStart && p.date < addDays(thisWeek, 7));
  const byStore = noStores();
  const categories = new Map<Category, number>();
  for (const p of inWindow) {
    byStore[p.store] += groceryTotal(p);
    const food = sumLines(p, true);
    if (!food) continue;
    const factor = groceryTotal(p) / food;
    for (const line of p.lines) {
      if (line.category !== 'nonfood') categories.set(line.category, (categories.get(line.category) ?? 0) + line.cents * factor);
    }
  }
  const windowIds = new Set(inWindow.map((p) => p.id));
  const value = (lots: AppData['lots']) => Math.round(lots.reduce((sum, l) => sum + l.grams * l.centsPerGram, 0));

  const paceCents = averageCents * 52;
  const year = today.slice(0, 4);
  return {
    weeks, current,
    rolling: {
      actualCents: rollingActual,
      projectedCents: rollingProjected,
      trackedWeeks, averageCents,
      remainingCents: settings.fourWeekTargetCents - rollingActual,
      remainingUpperCents: settings.fourWeekUpperCents - rollingActual,
      status: statusOf(rollingProjected, settings),
    },
    ahead: {
      actualCents: current.actualCents, projectedCents: aheadProjected, totalCents: aheadTotal,
      plannedWeeks: ahead.filter((w) => w.hasPlan || w.actualCents > 0).length,
      status: statusOf(aheadTotal, settings),
    },
    peak: { weekStart: peakWeek.weekStart, cents: peakWeek.rollingCents, status: statusOf(peakWeek.rollingCents, settings) },
    annual: {
      paceCents,
      yearToDateCents: data.purchases.filter((p) => p.date.slice(0, 4) === year).reduce((sum, p) => sum + groceryTotal(p), 0),
      status: paceCents < settings.annualMinCents ? 'below' : paceCents <= settings.annualMaxCents ? 'within' : 'above',
    },
    byStore,
    byCategory: [...categories].map(([category, cents]) => ({ category, cents: Math.round(cents) })).sort((a, b) => b.cents - a.cents),
    inventoryCents: value(data.lots.filter((l) => l.expires >= today)),
    onHandFromWindowCents: value(data.lots.filter((l) => l.purchaseId && windowIds.has(l.purchaseId) && l.expires >= today)),
  };
}

export interface Explanation { tone: BudgetStatus; headline: string; reasons: string[] }

/** Says plainly where the money went, using only recorded purchases and current lists. */
export function explainBudget(data: AppData, view: BudgetView, projection: Projection, catalog: Catalog, today: string): Explanation {
  const { settings } = data;
  const target = settings.fourWeekTargetCents;
  const upper = settings.fourWeekUpperCents;
  const worst = view.peak.cents > view.rolling.projectedCents ? view.peak.cents : view.rolling.projectedCents;
  const tone = statusOf(worst, settings);
  const usesProjection = worst > view.rolling.actualCents;
  const reasons: string[] = [];

  let headline: string;
  if (view.rolling.actualCents > upper) {
    headline = `You have spent ${dollars(view.rolling.actualCents)} over four weeks, ${dollars(view.rolling.actualCents - upper)} past your ${dollars(upper)} limit.`;
  } else if (view.rolling.actualCents > target) {
    headline = `You have spent ${dollars(view.rolling.actualCents)} over four weeks. That is ${dollars(view.rolling.actualCents - target)} over your ${dollars(target)} target and still under your ${dollars(upper)} limit.`;
  } else if (tone === 'over') {
    headline = `Spending so far is on target, but the plan would push a four-week total to ${dollars(worst)}, ${dollars(worst - upper)} past your ${dollars(upper)} limit.`;
  } else if (tone === 'stretch') {
    headline = `Spending so far is on target. The plan would take a four-week total to ${dollars(worst)}, ${dollars(worst - target)} over target and under your ${dollars(upper)} limit.`;
  } else {
    headline = usesProjection
      ? `On target. The highest four-week total in your plan is ${dollars(worst)} of ${dollars(target)}.`
      : `On target, with ${dollars(view.rolling.remainingCents)} of your ${dollars(target)} left.`;
  }
  if (tone === 'within') return { tone, headline, reasons };

  if (view.onHandFromWindowCents >= 1500) {
    reasons.push(`${dollars(view.onHandFromWindowCents)} of what you bought in this window is still in your kitchen and will feed later weeks.`);
  }
  const firstPurchase = data.purchases.reduce<string | null>((first, p) => (!first || p.date < first ? p.date : first), null);
  for (const w of view.weeks) {
    if (w.totalCents <= settings.weeklyMaxCents || w.untracked) continue;
    const costco = w.byStore.costco + w.projectedByStore.costco;
    const label = w.index === 0 ? 'This week' : `The week of ${shortDate(w.weekStart)}${w.index > 0 ? ' (planned)' : ''}`;
    reasons.push(
      costco >= w.totalCents * 0.4
        ? `${label} comes to ${dollars(w.totalCents)} because of a Costco restock of ${dollars(costco)}.`
        : `${label} comes to ${dollars(w.totalCents)}, above your usual ${dollars(settings.weeklyMaxCents)}. ${costco > 0 ? `${dollars(costco)} of it is from Costco.` : 'None of it is a Costco restock.'}`
          + (firstPurchase && weekOf(firstPurchase, settings.weekStart) === w.weekStart ? ' It is your first week on record, when staples are bought for the first time.' : ''),
    );
  }
  let priceGap = 0;
  const windowStart = addDays(weekOf(today, settings.weekStart), -21);
  for (const p of data.purchases) {
    if (p.date < windowStart) continue;
    for (const line of p.lines) {
      const pack = line.packageId ? catalog.packages.get(line.packageId) : undefined;
      if (pack) priceGap += line.cents - pack.startingCents * line.quantity;
    }
  }
  if (priceGap >= 500) reasons.push(`Prices on your receipts ran ${dollars(priceGap)} higher than this site's starting estimates.`);
  if (settings.mode === 'premium') reasons.push('Premium mode picks organic and higher-quality packages, which cost more.');
  if (projection.wasteCents >= 500) reasons.push(`About ${dollars(projection.wasteCents)} of food is likely to go unused in the current plan.`);
  reasons.push('Meals are not cut below anyone’s nutrition targets to hide an overspend.');
  return { tone, headline, reasons };
}
