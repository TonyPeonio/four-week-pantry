import { groceryTotal, receiptTotal } from './budget.ts';
import { buildCatalog, recipeItems, recipeNutrients, usualCentsPerGram, type Catalog } from './catalog.ts';
import { addDays, daysBetween, isISODate, weekOf } from './dates.ts';
import { DEFAULT_MEMBERS } from './defaults.ts';
import type { PlanRequest, PlanResult } from './planner.ts';
import { loggedMeals, mealKey, portionsFor, purchasedGrams } from './shopping.ts';
import type {
  AppData, DayPlan, FoodLog, InventoryEvent, Location, Lot, Member, Package, PlannedMeal, Purchase, PurchaseLine, Recipe, Settings, Slot,
} from './types.ts';

/**
 * Every change to the household's data. Each function takes the current data and returns new data, so a change either
 * happens completely or not at all, and all of it can be tested without a browser.
 */

export type Draft = Omit<Purchase, 'fingerprint' | 'confirmedAt'>;

export const newId = (prefix: string) => `${prefix}-${crypto.randomUUID()}`;

// ---- Settings and household -----------------------------------------------------------------------------------------

export const updateSettings = (data: AppData, patch: Partial<Settings>): AppData => ({ ...data, settings: { ...data.settings, ...patch } });

export const updateMember = (data: AppData, id: string, patch: Partial<Member>): AppData => ({
  ...data, members: data.members.map((m) => (m.id === id ? { ...m, ...patch } : m)),
});

export const MAX_HOUSEHOLD = 10;

/** Adds placeholder people or removes the last ones. */
export function setHouseholdSize(data: AppData, size: number): AppData {
  const wanted = Math.min(MAX_HOUSEHOLD, Math.max(1, Math.round(size)));
  const members = data.members.slice(0, wanted);
  for (let i = members.length; i < wanted; i++) {
    const base = DEFAULT_MEMBERS[i % 2]!;
    members.push({ ...base, id: newId('m'), name: `Person ${i + 1}` });
  }
  return { ...data, members };
}

export const removeMember = (data: AppData, id: string): AppData =>
  data.members.length <= 1 ? data : { ...data, members: data.members.filter((m) => m.id !== id) };

export const setCostcoWeek = (data: AppData, weekStart: string, on: boolean): AppData => ({
  ...data, costcoWeeks: { ...data.costcoWeeks, [weekStart]: on },
});

export function setSmallPack(data: AppData, weekStart: string, ingredientId: string, on: boolean): AppData {
  const rest = (data.smallPacks[weekStart] ?? []).filter((id) => id !== ingredientId);
  const smallPacks = { ...data.smallPacks, [weekStart]: on ? [...rest, ingredientId] : rest };
  if (!smallPacks[weekStart]!.length) delete smallPacks[weekStart];
  return { ...data, smallPacks };
}

export function toggleTick(data: AppData, weekStart: string, key: string): AppData {
  const now = data.ticked[weekStart] ?? [];
  return { ...data, ticked: { ...data.ticked, [weekStart]: now.includes(key) ? now.filter((k) => k !== key) : [...now, key] } };
}

// ---- Meal plan ------------------------------------------------------------------------------------------------------

/** Puts a generated plan in place. Locked, eaten and past meals are left exactly as they were. */
export function applyPlan(data: AppData, result: PlanResult, request: PlanRequest, today: string): AppData {
  const logged = loggedMeals(data);
  const days: Record<string, DayPlan> = { ...data.days };
  for (const { date, slot, meal } of result.meals) {
    const existing = days[date]?.[slot];
    if (date < today || logged.has(mealKey(date, slot)) || existing?.locked || existing?.status === 'out') continue;
    days[date] = { ...days[date], [slot]: meal };
  }
  // Start the Costco rhythm in the plan's first week, unless a recent trip already set it.
  let { settings } = data;
  const firstWeek = weekOf(request.start < today ? today : request.start, settings.weekStart);
  const recentTrip = data.purchases.some((p) => p.store === 'costco' && daysBetween(weekOf(p.date, settings.weekStart), firstWeek) < settings.costcoEveryWeeks * 7);
  if (!recentTrip && !Object.keys(data.days).some((d) => d >= today && d < firstWeek)) settings = { ...settings, costcoAnchor: firstWeek };
  return { ...data, days, settings };
}

/** Changes one meal. Meals already logged as eaten are history and stay put. */
export function setMeal(data: AppData, date: string, slot: Slot, patch: Partial<PlannedMeal>): AppData {
  if (loggedMeals(data).has(mealKey(date, slot))) return data;
  const existing: PlannedMeal = data.days[date]?.[slot] ?? { id: `${date}-${slot}`, recipeId: null, status: 'planned', locked: false };
  const next = { ...existing, ...patch };
  // Swaps belong to the recipe they were made on.
  if (patch.recipeId !== undefined && patch.recipeId !== existing.recipeId && !patch.subs) delete next.subs;
  return { ...data, days: { ...data.days, [date]: { ...data.days[date], [slot]: next } } };
}

/** Removes unlocked future meals from a run of days. */
export function clearDays(data: AppData, start: string, count: number, today: string): AppData {
  const logged = loggedMeals(data);
  const days = { ...data.days };
  for (let i = 0; i < count; i++) {
    const date = addDays(start, i);
    if (date < today || !days[date]) continue;
    const kept = Object.fromEntries(
      Object.entries(days[date]).filter(([slot, meal]) => meal!.locked || logged.has(mealKey(date, slot as Slot))),
    ) as DayPlan;
    if (Object.keys(kept).length) days[date] = kept;
    else delete days[date];
  }
  return { ...data, days };
}

// ---- Pantry ---------------------------------------------------------------------------------------------------------

const event = (e: Omit<InventoryEvent, 'id'>): InventoryEvent => ({ id: newId('e'), ...e });

/** Use-by date for food put away on a given day. */
export function useBy(catalog: Catalog, ingredientId: string, location: Location, from: string): string {
  const ingredient = catalog.ingredients.get(ingredientId);
  const days = ingredient?.life[location] ?? Math.min(...Object.values(ingredient?.life ?? { pantry: 7 }));
  return addDays(from, days);
}

export function addOnHand(
  data: AppData, catalog: Catalog, today: string, input: { ingredientId: string; grams: number; location: Location; expires?: string },
): AppData {
  if (!(input.grams > 0) || !catalog.ingredients.has(input.ingredientId)) return data;
  const centsPerGram = usualCentsPerGram(catalog, input.ingredientId);
  const lot: Lot = {
    id: newId('lot'), ingredientId: input.ingredientId, grams: input.grams, centsPerGram, acquired: today,
    expires: input.expires ?? useBy(catalog, input.ingredientId, input.location, today), location: input.location, purchaseId: null,
  };
  return {
    ...data,
    lots: [...data.lots, lot],
    events: [...data.events, event({
      date: today, type: 'onhand', ingredientId: lot.ingredientId, lotId: lot.id, grams: lot.grams, cents: Math.round(lot.grams * centsPerGram), refId: null,
    })],
  };
}

/** Takes food out of one lot because it was used outside the plan or thrown away. */
export function takeFromLot(data: AppData, lotId: string, grams: number, type: 'used' | 'waste', today: string): AppData {
  const lot = data.lots.find((l) => l.id === lotId);
  if (!lot || lot.grams <= 0 || !(grams > 0)) return data;
  const taken = Math.min(grams, lot.grams);
  return {
    ...data,
    lots: data.lots.map((l) => (l.id === lotId ? { ...l, grams: lot.grams - taken < 0.5 ? 0 : lot.grams - taken } : l)),
    events: [...data.events, event({
      date: today, type, ingredientId: lot.ingredientId, lotId, grams: -taken, cents: Math.round(taken * lot.centsPerGram), refId: null,
    })],
  };
}

/** Corrects a miscount. This is neither eating nor waste, so it does not touch those totals. */
export function correctLot(data: AppData, lotId: string, patch: { grams?: number; expires?: string }, today: string): AppData {
  const lot = data.lots.find((l) => l.id === lotId);
  if (!lot) return data;
  const grams = patch.grams !== undefined && patch.grams >= 0 ? patch.grams : lot.grams;
  const change = grams - lot.grams;
  return {
    ...data,
    lots: data.lots.map((l) => (l.id === lotId ? { ...l, grams, expires: patch.expires ?? l.expires } : l)),
    events: change === 0 ? data.events : [...data.events, event({
      date: today, type: 'adjust', ingredientId: lot.ingredientId, lotId, grams: change, cents: Math.round(Math.abs(change) * lot.centsPerGram), refId: null,
    })],
  };
}

/** Moves food between the pantry, fridge and freezer and gives it that place's storage time. */
export function moveLot(data: AppData, catalog: Catalog, lotId: string, location: Location, today: string): AppData {
  const lot = data.lots.find((l) => l.id === lotId);
  // Freezing does not rescue food that is already past its date.
  if (!lot || lot.location === location || lot.expires < today) return data;
  if (catalog.ingredients.get(lot.ingredientId)?.life[location] === undefined) return data;
  return {
    ...data, lots: data.lots.map((l) => (l.id === lotId ? { ...l, location, expires: useBy(catalog, l.ingredientId, location, today) } : l)),
  };
}

// ---- Eating ---------------------------------------------------------------------------------------------------------

/** Records a meal as eaten and takes its ingredients from the pantry, oldest first. */
export function logMeal(data: AppData, catalog: Catalog, date: string, slot: Slot, today: string, now: string, portions?: Record<string, number>): AppData {
  const meal = data.days[date]?.[slot];
  const recipe = meal?.recipeId && meal.status === 'planned' ? catalog.recipes.get(meal.recipeId) : undefined;
  if (!recipe || date > today || loggedMeals(data).has(mealKey(date, slot))) return data;
  const items = recipeItems(recipe, data.settings, meal!.subs);
  const base = recipeNutrients(recipe, items);
  const eaten = portions ?? portionsFor(data.members, slot, base[0]!);
  const servings = Object.values(eaten).reduce((sum, p) => sum + p, 0);

  const logId = newId('log');
  const lots = data.lots.map((l) => ({ ...l }));
  const byAge = [...lots].sort((a, b) => (a.expires < b.expires ? -1 : a.expires > b.expires ? 1 : 0));
  const taken: FoodLog['taken'] = [];
  const untracked: FoodLog['untracked'] = [];
  const events: InventoryEvent[] = [];
  for (const [ingredientId, needed] of purchasedGrams(catalog, items, servings)) {
    let need = needed;
    for (const lot of byAge) {
      if (need <= 0.01) break;
      if (lot.ingredientId !== ingredientId || lot.grams <= 0 || lot.expires < date) continue;
      const grams = Math.min(need, lot.grams);
      lot.grams = lot.grams - grams < 0.01 ? 0 : lot.grams - grams;
      need -= grams;
      const cents = grams * lot.centsPerGram;
      taken.push({ lotId: lot.id, ingredientId, grams, cents });
      events.push(event({ date, type: 'eaten', ingredientId, lotId: lot.id, grams: -grams, cents, refId: logId }));
    }
    if (need > 0.5) untracked.push({ ingredientId, grams: need, cents: need * usualCentsPerGram(catalog, ingredientId) });
  }
  const log: FoodLog = {
    id: logId, date, slot, recipeId: recipe.id, recipeName: recipe.name, portions: eaten, ...(meal!.subs ? { subs: meal!.subs } : {}),
    taken, untracked, loggedAt: now,
    nutrients: Object.fromEntries(Object.entries(eaten).map(([id, p]) => [id, base.map((v) => v * p)])),
  };
  return { ...data, lots, events: [...data.events, ...events], foodLogs: [...data.foodLogs, log] };
}

/** Undoes a logged meal and puts its food back in the same lots. */
export function unlogMeal(data: AppData, logId: string): AppData {
  const log = data.foodLogs.find((l) => l.id === logId);
  if (!log) return data;
  const back = new Map<string, number>();
  for (const t of log.taken) back.set(t.lotId, (back.get(t.lotId) ?? 0) + t.grams);
  return {
    ...data,
    lots: data.lots.map((l) => (back.has(l.id) ? { ...l, grams: l.grams + back.get(l.id)! } : l)),
    events: data.events.filter((e) => e.refId !== logId),
    foodLogs: data.foodLogs.filter((l) => l.id !== logId),
  };
}

// ---- Purchases ------------------------------------------------------------------------------------------------------

const normal = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Identical receipts give identical fingerprints, whatever order their lines were typed in. */
export function fingerprintOf(p: Draft): string {
  const lines = p.lines
    .map((l) => [l.packageId ?? l.ingredientId ?? normal(l.description), l.quantity, Math.round(l.grams), l.cents].join(':'))
    .sort()
    .join('|');
  return [p.store, p.date, receiptTotal(p), lines].join('#');
}

export type DuplicateKind = 'photo' | 'number' | 'identical' | 'similar';
export interface Duplicate {
  kind: DuplicateKind;
  purchase: Purchase;
  /** The same photo or receipt number is always the same receipt. The others may be a genuine second trip. */
  certain: boolean;
}

export function findDuplicate(data: Pick<AppData, 'purchases'>, draft: Draft, replacing?: string): Duplicate | null {
  const others = data.purchases.filter((p) => p.id !== replacing);
  const number = normal(draft.receiptNumber);
  const print = fingerprintOf(draft);
  const total = receiptTotal(draft);
  for (const purchase of others) {
    if (draft.photoHash && purchase.photoHash === draft.photoHash) return { kind: 'photo', purchase, certain: true };
    if (number && purchase.store === draft.store && normal(purchase.receiptNumber) === number) return { kind: 'number', purchase, certain: true };
  }
  const same = others.find((p) => p.fingerprint === print);
  if (same) return { kind: 'identical', purchase: same, certain: false };
  const close = others.find((p) => p.store === draft.store && p.date === draft.date && receiptTotal(p) === total);
  return close ? { kind: 'similar', purchase: close, certain: false } : null;
}

/** Far beyond any real grocery line, so a slip of the keyboard is caught before it is saved. */
const MAX_CENTS = 1_000_000;
const MAX_GRAMS = 1_000_000;

/** What still has to be fixed before a purchase can be confirmed. */
export function draftProblems(draft: Draft, today: string): string[] {
  const problems: string[] = [];
  if (!draft.lines.length) problems.push('Add at least one item.');
  if (!isISODate(draft.date)) problems.push('Enter the date of the purchase.');
  else if (draft.date > today) problems.push('The purchase date is in the future.');
  draft.lines.forEach((l, i) => {
    const name = l.description.trim() || `Item ${i + 1}`;
    if (!l.description.trim()) problems.push(`Item ${i + 1} needs a name.`);
    if (!(l.quantity > 0 && l.quantity <= 1000)) problems.push(`${name}: enter a quantity from 1 to 1,000.`);
    if (!(l.cents >= 0 && l.cents <= MAX_CENTS)) problems.push(`${name}: enter the price paid.`);
    if (l.ingredientId && !(l.grams > 0 && l.grams <= MAX_GRAMS)) problems.push(`${name}: enter the size, so it can go in your pantry.`);
  });
  const plain = (cents: number) => cents >= 0 && cents <= MAX_CENTS;
  if (!plain(draft.taxCents) || !plain(draft.discountCents)) problems.push('Enter tax and discounts as plain amounts, or leave them empty.');
  if (draft.lines.length && receiptTotal(draft) < 0) problems.push('The discount is larger than the total.');
  return problems;
}

export type ConfirmResult =
  | { ok: true; data: AppData }
  | { ok: false; reason: 'duplicate'; duplicate: Duplicate }
  | { ok: false; reason: 'invalid'; problems: string[] };

interface ConfirmOptions {
  /** The household says a matching receipt really is a second purchase. */
  separate?: boolean;
  /** Id of a purchase this one corrects. */
  replacing?: string;
}

/**
 * The only way money and food enter the records. Nothing changes until the household confirms, and confirming the
 * same purchase twice changes nothing the second time.
 */
export function confirmPurchase(data: AppData, catalog: Catalog, draft: Draft, today: string, now: string, options: ConfirmOptions = {}): ConfirmResult {
  const problems = draftProblems(draft, today);
  if (problems.length) return { ok: false, reason: 'invalid', problems };
  const { replacing } = options;
  // A double click sends the same draft twice.
  if (!replacing && data.purchases.some((p) => p.id === draft.id)) return { ok: true, data };
  const duplicate = findDuplicate(data, draft, replacing);
  if (duplicate && (duplicate.certain || !options.separate)) return { ok: false, reason: 'duplicate', duplicate };

  const old = replacing ? data.purchases.find((p) => p.id === replacing) : undefined;
  const purchase: Purchase = { ...draft, id: replacing ?? draft.id, fingerprint: fingerprintOf(draft), confirmedAt: now };

  // Spread tax and discounts over the food, so pantry value matches what was really paid.
  const foodCents = purchase.lines.reduce((sum, l) => sum + (l.category === 'nonfood' ? 0 : l.cents), 0);
  const factor = foodCents > 0 ? groceryTotal(purchase) / foodCents : 1;

  const oldLots = new Map(data.lots.filter((l) => old && l.purchaseId === old.id).map((l) => [l.id, l]));
  const oldLines = new Map((old?.lines ?? []).map((l) => [l.id, l]));
  const lots: Lot[] = [];
  const events: InventoryEvent[] = [];
  for (const line of purchase.lines) {
    if (!line.ingredientId || !(line.grams > 0)) continue;
    const id = `lot-${line.id}`;
    const before = oldLots.get(id);
    const beforeLine = oldLines.get(line.id);
    // When correcting a purchase, food already eaten from it stays eaten.
    const gone = before && beforeLine && before.ingredientId === line.ingredientId ? Math.max(0, beforeLine.grams - before.grams) : 0;
    const moved = before && beforeLine?.location === line.location && beforeLine.location !== before.location ? before.location : line.location;
    lots.push({
      id, ingredientId: line.ingredientId, grams: Math.max(0, line.grams - gone), centsPerGram: (line.cents * factor) / line.grams,
      acquired: purchase.date,
      expires: before && moved === before.location && old?.date === purchase.date && before.ingredientId === line.ingredientId
        ? before.expires : useBy(catalog, line.ingredientId, moved, purchase.date),
      location: moved, purchaseId: purchase.id,
    });
    events.push(event({
      date: purchase.date, type: 'purchase', ingredientId: line.ingredientId, lotId: id, grams: line.grams,
      cents: Math.round(line.cents * factor), refId: purchase.id,
    }));
  }
  const price = new Map(lots.map((l) => [l.id, l.centsPerGram]));
  const revalue = <T extends { lotId: string | null; grams: number; cents: number }>(row: T): T =>
    old && row.lotId && price.has(row.lotId) ? { ...row, cents: Math.abs(row.grams) * price.get(row.lotId)! } : row;

  const next: AppData = {
    ...data,
    purchases: old ? data.purchases.map((p) => (p.id === old.id ? purchase : p)) : [...data.purchases, purchase],
    lots: [...data.lots.filter((l) => !old || l.purchaseId !== old.id), ...lots],
    events: [...data.events.filter((e) => !(old && e.type === 'purchase' && e.refId === old.id)).map(revalue), ...events],
    foodLogs: old ? data.foodLogs.map((log) => ({ ...log, taken: log.taken.map(revalue) })) : data.foodLogs,
  };
  const packs = [...purchase.lines, ...(old?.lines ?? [])].flatMap((l) => (l.packageId ? [l.packageId] : []));
  return { ok: true, data: relearnPrices(next, packs) };
}

/** Removes a purchase, its spending, and whatever is left of its food. */
export function deletePurchase(data: AppData, id: string): AppData {
  const purchase = data.purchases.find((p) => p.id === id);
  if (!purchase) return data;
  const next: AppData = {
    ...data,
    purchases: data.purchases.filter((p) => p.id !== id),
    lots: data.lots.filter((l) => l.purchaseId !== id),
    events: data.events.filter((e) => !(e.type === 'purchase' && e.refId === id)),
  };
  return relearnPrices(next, purchase.lines.flatMap((l) => (l.packageId ? [l.packageId] : [])));
}

/** Sets each package's price from the most recent receipt that includes it. Prices typed in by hand are kept. */
function relearnPrices(data: AppData, packageIds: readonly string[]): AppData {
  const packages = buildCatalog(data).packages;
  const prices = { ...data.prices };
  for (const id of new Set(packageIds)) {
    let latest: { date: string; line: PurchaseLine } | null = null;
    for (const p of data.purchases) {
      const line = p.lines.find((l) => l.packageId === id && l.grams > 0 && l.cents > 0);
      if (line && (!latest || p.date >= latest.date)) latest = { date: p.date, line };
    }
    const now = prices[id];
    if (now?.source === 'manual' && (!latest || now.date > latest.date)) continue;
    const pack = packages.get(id);
    if (!latest || !pack) {
      if (now?.source === 'receipt') delete prices[id];
      continue;
    }
    // Weighed items vary in size, so scale to the size on the list.
    prices[id] = { cents: Math.max(1, Math.round((latest.line.cents / latest.line.grams) * pack.grams)), date: latest.date, source: 'receipt' };
  }
  return { ...data, prices };
}

// ---- Prices, packages and recipes -------------------------------------------------------------------------------------

export function setPrice(data: AppData, packageId: string, cents: number, today: string): AppData {
  if (!(cents > 0)) return data;
  return { ...data, prices: { ...data.prices, [packageId]: { cents: Math.round(cents), date: today, source: 'manual' } } };
}

export function resetPrice(data: AppData, packageId: string): AppData {
  const prices = { ...data.prices };
  delete prices[packageId];
  return { ...data, prices };
}

export const addPackage = (data: AppData, pack: Omit<Package, 'id' | 'custom'>): AppData => ({
  ...data, customPackages: [...data.customPackages, { ...pack, id: newId('pack'), custom: true }],
});

export const removePackage = (data: AppData, id: string): AppData => ({
  ...resetPrice(data, id), customPackages: data.customPackages.filter((p) => p.id !== id),
});

export function saveRecipe(data: AppData, recipe: Recipe): AppData {
  const custom = { ...recipe, custom: true };
  const exists = data.customRecipes.some((r) => r.id === recipe.id);
  return { ...data, customRecipes: exists ? data.customRecipes.map((r) => (r.id === recipe.id ? custom : r)) : [...data.customRecipes, custom] };
}

/** Deletes a household recipe and takes it out of upcoming meals. Meals already eaten keep their record. */
export function deleteRecipe(data: AppData, id: string): AppData {
  const logged = loggedMeals(data);
  const days: Record<string, DayPlan> = {};
  for (const [date, day] of Object.entries(data.days)) {
    const kept = Object.entries(day).filter(([slot, meal]) => meal!.recipeId !== id || logged.has(mealKey(date, slot as Slot)));
    if (kept.length) days[date] = Object.fromEntries(kept) as DayPlan;
  }
  const without = (list: string[]) => list.filter((r) => r !== id);
  return {
    ...data, days,
    customRecipes: data.customRecipes.filter((r) => r.id !== id),
    settings: {
      ...data.settings, favoriteRecipes: without(data.settings.favoriteRecipes), excludedRecipes: without(data.settings.excludedRecipes),
    },
  };
}
