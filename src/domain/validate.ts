import { INGREDIENTS } from '../data/ingredients.ts';
import { isISODate } from './dates.ts';
import { SCHEMA_VERSION, defaultSettings } from './defaults.ts';
import { NUTRIENTS } from './nutrition.ts';
import type { AppData } from './types.ts';

/** Checks data from a backup file or an older version of the site before any of it is trusted. */

export class InvalidData extends Error {}

type Check<T> = (value: unknown, path: string) => T;
const fail = (path: string, wanted: string): never => {
  throw new InvalidData(`${path || 'The file'} should be ${wanted}.`);
};

const text = (max = 400): Check<string> => (v, p) => (typeof v === 'string' && v.length <= max ? v : fail(p, 'text'));
const bool: Check<boolean> = (v, p) => (typeof v === 'boolean' ? v : fail(p, 'true or false'));
const num = (min: number, max: number): Check<number> => (v, p) =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : fail(p, `a number from ${min} to ${max}`);
const whole = (min: number, max: number): Check<number> => (v, p) => (Number.isInteger(v) ? num(min, max)(v, p) : fail(p, 'a whole number'));
const date: Check<string> = (v, p) => (isISODate(v) ? v : fail(p, 'a date like 2026-12-24'));
const oneOf = <T extends string>(...options: T[]): Check<T> => (v, p) => (options.includes(v as T) ? (v as T) : fail(p, `one of ${options.join(', ')}`));
const orNull = <T>(check: Check<T>): Check<T | null> => (v, p) => (v === null ? null : check(v, p));
const list = <T>(check: Check<T>, max = 100_000): Check<T[]> => (v, p) =>
  Array.isArray(v) && v.length <= max ? v.map((x, i) => check(x, `${p}[${i}]`)) : fail(p, 'a list');
const plain = (v: unknown, p: string) =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : fail(p, 'a group of values');
const BLOCKED = new Set(['__proto__', 'constructor', 'prototype']);
const record = <T>(check: Check<T>, key: Check<string> = text(200)): Check<Record<string, T>> => (v, p) =>
  Object.fromEntries(Object.entries(plain(v, p)).filter(([k]) => !BLOCKED.has(k)).map(([k, x]) => [key(k, `${p} key`), check(x, `${p}.${k}`)]));

type Shape = Record<string, Check<unknown>>;
type Out<S extends Shape> = { [K in keyof S]: ReturnType<S[K]> };
/** Keys named in `optional` may be missing. Unknown keys are dropped. */
const object = <S extends Shape, O extends keyof S = never>(shape: S, optional: readonly O[] = []): Check<Omit<Out<S>, O> & Partial<Pick<Out<S>, O>>> => (v, p) => {
  const source = plain(v, p);
  const out: Record<string, unknown> = {};
  for (const [key, check] of Object.entries(shape)) {
    if (source[key] === undefined && (optional as readonly string[]).includes(key)) continue;
    out[key] = check(source[key], p ? `${p}.${key}` : key);
  }
  return out as Omit<Out<S>, O> & Partial<Pick<Out<S>, O>>;
};

const foodIds = new Set(INGREDIENTS.map((i) => i.id));
const food: Check<string> = (v, p) => (typeof v === 'string' && foodIds.has(v) ? v : fail(p, 'a food this site knows'));
const id = text(120);
const money = num(0, 1e8);
const grams = num(0, 1e7);
const slot = oneOf('breakfast', 'lunch', 'dinner', 'snack');
const store = oneOf('costco', 'walmart', 'other');
const place = oneOf('pantry', 'fridge', 'freezer');
const category = oneOf('meat', 'seafood', 'eggs', 'dairy', 'grains', 'legumes', 'nuts', 'produce', 'frozenVeg', 'frozenFruit', 'pantry', 'other', 'nonfood');
const avoid = oneOf('pork', 'beef', 'poultry', 'fish', 'shellfish', 'dairy', 'egg', 'gluten', 'soy', 'peanut', 'treenut', 'sesame');
const subs = record(food, food);

const settings = object({
  weeklyMinCents: money, weeklyMaxCents: money, fourWeekTargetCents: money, fourWeekUpperCents: money, annualMinCents: money, annualMaxCents: money,
  flexibleWeekly: bool, mode: oneOf('economy', 'balanced', 'premium', 'pantry'), weekStart: whole(0, 6),
  stores: object({ costco: bool, walmart: bool }), costcoEveryWeeks: whole(1, 8), costcoAnchor: date,
  avoid: list(avoid), excludedIngredients: list(food), excludedRecipes: list(id), favoriteRecipes: list(id),
  freezerLitres: num(0, 5000), fridgeLitres: num(0, 5000), pantryLitres: num(0, 5000), maxSupplyWeeks: whole(1, 52), groceryTaxPct: num(0, 25),
  units: oneOf('us', 'metric'),
});
const member = object({
  id, name: text(60), sex: oneOf('female', 'male'), age: whole(1, 110), heightCm: num(50, 250), weightKg: num(5, 350),
  activity: oneOf('low', 'light', 'moderate', 'high'), goal: oneOf('maintain', 'lose', 'gain'), kcalOverride: num(500, 8000), proteinOverride: num(5, 400),
}, ['kcalOverride', 'proteinOverride']);
const recipe = object({
  id, name: text(120), slots: list(slot, 4), items: list(object({ id: food, grams: num(0.1, 5000) }), 60), active: num(0, 1000), total: num(0, 3000),
  quality: whole(1, 5), cooked: bool, batch: bool, steps: list(text(1000), 40), custom: bool,
}, ['custom']);
const pack = object({
  id, ingredientId: food, store, label: text(120), grams: num(1, 1e6), cents: num(1, 1e7), bulk: bool, premium: bool, checked: bool, custom: bool,
}, ['bulk', 'premium', 'checked', 'custom']);
const meal = object({ id, recipeId: orNull(id), status: oneOf('planned', 'out'), locked: bool, subs }, ['subs']);
const day = object({ breakfast: meal, lunch: meal, dinner: meal, snack: meal }, ['breakfast', 'lunch', 'dinner', 'snack']);
const line = object({
  id, description: text(200), ingredientId: orNull(food), packageId: orNull(id), quantity: num(0, 1000), grams, cents: money, category, location: place,
});
const purchase = object({
  id, date, store, lines: list(line, 500), taxCents: money, discountCents: money, source: oneOf('list', 'manual', 'receipt', 'photo'),
  receiptNumber: text(80), photoHash: text(80), fingerprint: text(60_000), confirmedAt: text(40),
});
const lot = object({ id, ingredientId: food, grams, centsPerGram: num(0, 1e5), acquired: date, expires: date, location: place, purchaseId: orNull(id) });
const event = object({
  id, date, type: oneOf('purchase', 'onhand', 'eaten', 'used', 'waste', 'adjust'), ingredientId: food, lotId: orNull(id),
  grams: num(-1e7, 1e7), cents: money, refId: orNull(id),
});
const nutrients: Check<number[]> = (v, p) => {
  const values = list(num(0, 1e7))(v, p);
  return values.length === NUTRIENTS.length ? values : fail(p, `a list of ${NUTRIENTS.length} numbers`);
};
const foodLog = object({
  id, date, slot, recipeId: id, recipeName: text(120), portions: record(num(0, 20)), subs,
  taken: list(object({ lotId: id, ingredientId: food, grams, cents: money }), 500),
  untracked: list(object({ ingredientId: food, grams, cents: money }), 500),
  nutrients: record(nutrients), loggedAt: text(40),
}, ['subs']);

const appData = object({
  schemaVersion: whole(1, SCHEMA_VERSION), createdOn: date, onboarded: bool, demo: bool, settings,
  members: list(member, 20), customRecipes: list(recipe, 2000), customPackages: list(pack, 5000),
  prices: record(object({ cents: num(1, 1e7), date, source: oneOf('manual', 'receipt') })),
  days: record(day, date), purchases: list(purchase), lots: list(lot), events: list(event), foodLogs: list(foodLog),
  ticked: record(list(id), date), costcoWeeks: record(bool, date), smallPacks: record(list(food), date),
});

const unique = (rows: readonly { id: string }[], what: string) => {
  if (new Set(rows.map((r) => r.id)).size !== rows.length) throw new InvalidData(`${what} contains the same entry twice.`);
};

export function checkData(raw: unknown): AppData {
  const source = plain(raw, 'The file');
  if (typeof source.schemaVersion === 'number' && source.schemaVersion > SCHEMA_VERSION) {
    throw new InvalidData('This backup was made by a newer version of the site. Reload the page and try again.');
  }
  // Settings added in later versions get their default value.
  const created = isISODate(source.createdOn) ? source.createdOn : '2026-12-24';
  const filled = { ...source, settings: { ...defaultSettings(created), ...plain(source.settings, 'settings') } };
  const data: AppData = appData(filled, '');
  if (!data.members.length) throw new InvalidData('The household needs at least one person.');
  if (!data.settings.stores.costco && !data.settings.stores.walmart) throw new InvalidData('At least one store must be switched on.');
  unique(data.members, 'The household');
  unique(data.purchases, 'The purchase history');
  unique(data.lots, 'The pantry');
  unique(data.foodLogs, 'The food log');
  return data;
}

const FILE_KIND = 'four-week-pantry-backup';

export const backupText = (data: AppData, now: string) => JSON.stringify({ kind: FILE_KIND, savedAt: now, data }, null, 1);

export function readBackup(textContent: string): AppData {
  let raw: unknown;
  try {
    raw = JSON.parse(textContent);
  } catch {
    throw new InvalidData('This is not a backup file from this site.');
  }
  if (typeof raw !== 'object' || raw === null || (raw as { kind?: unknown }).kind !== FILE_KIND) {
    throw new InvalidData('This is not a backup file from this site.');
  }
  return checkData((raw as { data?: unknown }).data);
}
