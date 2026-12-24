import { LIQUID } from '../data/ingredients.ts';
import { formatMoney } from '../domain/budget.ts';
import type { Activity, Avoid, Category, Goal, Ingredient, Location, Mode, PurchaseSource, Settings, Slot, StoreId } from '../domain/types.ts';

type Units = Settings['units'];

export const money = (cents: number) => formatMoney(cents);

export const STORE_NAME: Record<StoreId, string> = { costco: 'Costco', walmart: 'Walmart', other: 'Other store' };
export const SLOT_NAME: Record<Slot, string> = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snack' };
export const PLACE_NAME: Record<Location, string> = { pantry: 'Pantry', fridge: 'Fridge', freezer: 'Freezer' };
export const SOURCE_NAME: Record<PurchaseSource, string> = { list: 'From the shopping list', manual: 'Typed in', receipt: 'From receipt text', photo: 'From a photo' };
export const CATEGORY_NAME: Record<Category, string> = {
  meat: 'Meat and poultry', seafood: 'Seafood', eggs: 'Eggs', dairy: 'Dairy', grains: 'Grains and bread', legumes: 'Beans, lentils and tofu',
  nuts: 'Nuts and seeds', produce: 'Fresh produce', frozenVeg: 'Frozen vegetables', frozenFruit: 'Frozen fruit', pantry: 'Pantry staples',
  other: 'Other groceries', nonfood: 'Household supplies',
};
export const MODE_INFO: Record<Mode, { name: string; blurb: string }> = {
  economy: { name: 'Economy', blurb: 'Lowest cost that still meets everyone’s nutrition targets. Repeats favorite cheap meals more often.' },
  balanced: { name: 'Balanced', blurb: 'Uses the budget well: good variety, quality and cooking time within your four-week target.' },
  premium: { name: 'Premium', blurb: 'More variety, seafood and organic options. Costs more and says so.' },
  pantry: { name: 'Use what we have', blurb: 'Plans around the food already in your pantry, fridge and freezer first.' },
};
export const MODES: readonly Mode[] = ['economy', 'balanced', 'premium', 'pantry'];
export const AVOID_NAME: Record<Avoid, string> = {
  pork: 'Pork', beef: 'Beef', poultry: 'Poultry', fish: 'Fish', shellfish: 'Shellfish', dairy: 'Dairy', egg: 'Eggs', gluten: 'Gluten', soy: 'Soy',
  peanut: 'Peanuts', treenut: 'Tree nuts', sesame: 'Sesame',
};
export const AVOIDS = Object.keys(AVOID_NAME) as Avoid[];
export const ACTIVITY_NAME: Record<Activity, string> = {
  low: 'Mostly sitting', light: 'Some walking most days', moderate: 'Active, exercise 3 to 5 days a week', high: 'Very active, hard exercise most days',
};
export const GOAL_NAME: Record<Goal, string> = { maintain: 'Stay the same', lose: 'Lose slowly', gain: 'Gain slowly' };

// ---- Amounts ----------------------------------------------------------------------------------------------------------

const OZ = 28.3495;
const LB = 453.592;
const neat = (n: number, digits: number) => n.toLocaleString('en-US', { maximumFractionDigits: digits });

export function weight(grams: number, units: Units): string {
  if (units === 'metric') return grams >= 1000 ? `${neat(grams / 1000, 2)} kg` : `${neat(grams, grams < 10 ? 1 : 0)} g`;
  if (grams >= 15.95 * OZ) return `${neat(grams / LB, grams < 10 * LB ? 2 : 1)} lb`;
  return `${neat(grams / OZ, 1)} oz`;
}

const ML_FLOZ = 29.5735;
const ML_GALLON = 3785.41;

function volume(id: string, grams: number, units: Units): string {
  const ml = grams / LIQUID[id]!;
  if (units === 'metric') return ml >= 1000 ? `${neat(ml / 1000, 2)} L` : `${neat(ml, 0)} mL`;
  return ml >= ML_GALLON / 2.05 ? `${neat(ml / ML_GALLON, 2)} gal` : `${neat(ml / ML_FLOZ, 1)} fl oz`;
}

const counted = (i: Ingredient) => i.piece && (i.category === 'eggs' || i.category === 'grains' || i.piece.many === 'cans');
const plural = (n: number, i: Ingredient) => (n === 1 ? i.piece!.one : i.piece!.many);

/** An amount as it sits on a shelf: "18 eggs", "0.5 gal", "3 lb (about 7 bananas)". */
export function shelfAmount(i: Ingredient, grams: number, units: Units): string {
  if (counted(i)) {
    const n = grams / i.piece!.grams;
    // Less than a quarter of a can or an egg reads better as a weight than as "0 cans".
    if (n < 0.2) return weight(grams, units);
    const shown = n >= 10 ? Math.round(n) : Math.round(n * 4) / 4;
    return `${neat(shown, 2)} ${plural(shown, i)}`;
  }
  if (LIQUID[i.id]) return volume(i.id, grams, units);
  const base = weight(grams, units);
  if (!i.piece) return base;
  const n = Math.round(grams / i.piece.grams);
  return n >= 1 ? `${base} (about ${n} ${plural(n, i)})` : base;
}

/** Grams in a level cup or tablespoon, from USDA household measures. */
const MEASURE: Record<string, { cup?: number; tbsp?: number }> = {
  milk: { cup: 244 }, soy_milk: { cup: 243 }, greek_yogurt: { cup: 245 }, cottage_cheese: { cup: 226 }, cheddar: { cup: 113 }, mozzarella: { cup: 113 },
  parmesan: { tbsp: 5 }, feta: { cup: 150 }, butter: { tbsp: 14.2 }, white_rice: { cup: 185 }, brown_rice: { cup: 187 }, oats: { cup: 81 },
  quinoa: { cup: 170 }, bran_flakes: { cup: 40 }, ww_flour: { cup: 120 }, lentils: { cup: 192 }, edamame: { cup: 155 }, hummus: { tbsp: 15 },
  peanut_butter: { tbsp: 16 }, almonds: { cup: 143 }, walnuts: { cup: 117 }, chia: { tbsp: 12 }, grapes: { cup: 151 }, blueberries: { cup: 148 },
  spinach: { cup: 30 }, romaine: { cup: 47 }, broccoli: { cup: 91 }, carrots: { cup: 128 }, cabbage: { cup: 70 }, mushrooms: { cup: 70 },
  tomatoes: { cup: 180 }, fz_broccoli: { cup: 156 }, fz_peas: { cup: 134 }, fz_corn: { cup: 136 }, fz_mixed_veg: { cup: 135 }, fz_green_beans: { cup: 121 },
  fz_blueberries: { cup: 155 }, fz_strawberries: { cup: 149 }, fz_mango: { cup: 165 }, tomato_paste: { tbsp: 16 }, marinara: { cup: 255 }, salsa: { cup: 259 },
  broth: { cup: 240 }, olive_oil: { tbsp: 13.5 }, canola_oil: { tbsp: 14 }, soy_sauce: { tbsp: 16 }, honey: { tbsp: 21 }, mayo: { tbsp: 13.8 },
  lemon_juice: { tbsp: 15 }, raisins: { cup: 145 }, chili_powder: { tbsp: 8 }, cumin: { tbsp: 6.3 }, curry_powder: { tbsp: 6.3 }, oregano: { tbsp: 3 },
  garlic_powder: { tbsp: 9.3 }, cinnamon: { tbsp: 7.8 }, salt: { tbsp: 18 }, baking_powder: { tbsp: 13.8 }, garlic: { tbsp: 8.5 },
};

const PARTS: [number, string][] = [[0, ''], [0.25, '¼'], [1 / 3, '⅓'], [0.5, '½'], [2 / 3, '⅔'], [0.75, '¾'], [1, '']];

/** 1.3 becomes "1⅓". */
export function fraction(n: number): string {
  if (n >= 10) return String(Math.round(n));
  let whole = Math.floor(n);
  const rest = n - whole;
  const best = PARTS.reduce((a, b) => (Math.abs(b[0] - rest) < Math.abs(a[0] - rest) ? b : a));
  if (best[0] === 1) whole++;
  return whole ? `${whole}${best[1]}` : best[1] || '0';
}

function spoons(grams: number, m: { cup?: number; tbsp?: number }): string {
  const cup = m.cup ?? m.tbsp! * 16;
  const tbsp = cup / 16;
  if (grams >= cup * 0.23) {
    const text = fraction(grams / cup);
    return `${text} ${grams / cup > 1.12 ? 'cups' : 'cup'}`;
  }
  if (grams >= tbsp * 0.9) return `${fraction(Math.round((grams / tbsp) * 2) / 2)} tbsp`;
  const tsp = (grams / tbsp) * 3;
  return tsp < 0.2 ? 'a pinch' : `${fraction(tsp)} tsp`;
}

/** An edible amount as you would measure it while cooking: "1½ cups (6.4 oz)". */
export function cookAmount(i: Ingredient, edible: number, units: Units): string {
  const plain = weight(edible, units);
  if (i.piece) {
    const n = edible / i.edible / i.piece.grams;
    if (n >= 0.2) return `${fraction(n)} ${n <= 1.12 ? i.piece.one : i.piece.many} (${plain})`;
  }
  const m = MEASURE[i.id];
  return m ? `${spoons(edible, m)} (${plain})` : plain;
}

export interface UnitChoice { id: string; label: string; grams: number }

/** Units a person might type an amount of this food in, most natural first. */
export function unitChoices(i: Ingredient | undefined, units: Units): UnitChoice[] {
  const weights: UnitChoice[] = units === 'metric'
    ? [{ id: 'g', label: 'g', grams: 1 }, { id: 'kg', label: 'kg', grams: 1000 }, { id: 'oz', label: 'oz', grams: OZ }, { id: 'lb', label: 'lb', grams: LB }]
    : [{ id: 'lb', label: 'lb', grams: LB }, { id: 'oz', label: 'oz', grams: OZ }, { id: 'g', label: 'g', grams: 1 }, { id: 'kg', label: 'kg', grams: 1000 }];
  if (!i) return weights;
  const extra: UnitChoice[] = [];
  if (i.piece) extra.push({ id: 'piece', label: i.piece.many, grams: i.piece.grams });
  const density = LIQUID[i.id];
  if (density) {
    const us = [{ id: 'gal', label: 'gallons', grams: ML_GALLON * density }, { id: 'floz', label: 'fl oz', grams: ML_FLOZ * density }];
    const metric = [{ id: 'l', label: 'litres', grams: 1000 * density }, { id: 'ml', label: 'mL', grams: density }];
    extra.push(...(units === 'metric' ? [...metric, ...us] : [...us, ...metric]));
  }
  return [...extra, ...weights];
}

/** The first unit that shows this amount as a sensible number: 1.9 oz, not 0.12 lb. */
export const unitFor = (choices: UnitChoice[], grams: number): string => (choices.find((u) => grams / u.grams >= 0.5) ?? choices.find((u) => u.id === 'g')!).id;

/** Units for an ingredient that is ready to cook: peeled, trimmed and drained. */
export function cookingUnits(i: Ingredient | undefined): UnitChoice[] {
  const weights: UnitChoice[] = [{ id: 'g', label: 'g', grams: 1 }, { id: 'oz', label: 'oz', grams: OZ }, { id: 'lb', label: 'lb', grams: LB }];
  if (!i) return weights;
  const choices: UnitChoice[] = i.piece ? [{ id: 'piece', label: i.piece.many, grams: i.piece.grams * i.edible }] : [];
  const m = MEASURE[i.id];
  if (m) {
    const cup = m.cup ?? m.tbsp! * 16;
    choices.push({ id: 'cup', label: 'cups', grams: cup }, { id: 'tbsp', label: 'tbsp', grams: cup / 16 }, { id: 'tsp', label: 'tsp', grams: cup / 48 });
  }
  return [...choices, ...weights];
}

/** Rounds for an input box, without a trail of decimals. */
export const tidy = (n: number, digits = 2) => Number(n.toFixed(digits));

export const minutes = (n: number) => (n < 60 ? `${n} min` : `${Math.floor(n / 60)} hr${n % 60 ? ` ${n % 60} min` : ''}`);
export const percent = (share: number) => `${Math.round(share * 100)}%`;
export const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
