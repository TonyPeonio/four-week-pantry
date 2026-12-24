import {
  mainProtein, proteinFamily, recipeAllowed, recipeItems, recipeNutrients, shoppablePacks, usualCentsPerGram, type Catalog, type PricedPackage,
} from './catalog.ts';
import { addDays, daysBetween, weekOf } from './dates.ts';
import { groceryTotal } from './budget.ts';
import { ESSENTIAL, N, NUTRIENTS, SLOT_SHARE, portionFor, targetsFor } from './nutrition.ts';
import { isCostcoWeek, loggedMeals, mealKey } from './shopping.ts';
import { simulateStock, type StockLot, type StockResult, type StockRules, type Trip } from './stock.ts';
import { SLOTS, type AppData, type Ingredient, type Mode, type PlannedMeal, type Recipe, type Slot } from './types.ts';

/**
 * Chooses recipes for every open meal at once. It starts from a reasonable random plan and keeps trying single
 * changes, holding on to the ones that lower a score made of nutrition gaps, what the resulting shopping would cost,
 * waste, variety, and cooking time. Nutrition gaps weigh far more than money, so the budget can never win over them.
 */

export interface PlanRequest {
  /** First day to fill. Days before today are never touched. */
  start: string;
  days: number;
  seed: number;
  /** More tries give a better plan and take longer. */
  effort?: number;
}

export interface PlanResult {
  meals: { date: string; slot: Slot; meal: PlannedMeal }[];
  /** Slots with too few allowed recipes to plan well. */
  thinSlots: Slot[];
  score: number;
}

interface ModeWeights {
  cost: number;
  overTarget: number;
  overUpper: number;
  /** Times a recipe may appear in a week, and in four weeks, before it counts against the plan. */
  repeatsLight: number;
  repeatsMain: number;
  monthLight: number;
  monthMain: number;
  repeatPenalty: number;
  /** Cents per active minute. */
  minute: number;
  quality: number;
  /** Reward per cent of food used from the pantry. */
  useStock: number;
}

const WEIGHTS: Record<Mode, ModeWeights> = {
  economy: { cost: 1.5, overTarget: 2, overUpper: 4, repeatsLight: 3, repeatsMain: 2, monthLight: 8, monthMain: 5, repeatPenalty: 160, minute: 2, quality: 0, useStock: 0 },
  // Money is a light touch until the four-week target, then a firm one: the budget is there to be used well.
  balanced: { cost: 0.3, overTarget: 2.2, overUpper: 6, repeatsLight: 2, repeatsMain: 2, monthLight: 4, monthMain: 3, repeatPenalty: 420, minute: 5, quality: 230, useStock: 0 },
  premium: { cost: 0.12, overTarget: 0.25, overUpper: 1.5, repeatsLight: 2, repeatsMain: 1, monthLight: 4, monthMain: 2, repeatPenalty: 560, minute: 2, quality: 480, useStock: 0 },
  pantry: { cost: 1.1, overTarget: 2, overUpper: 4, repeatsLight: 3, repeatsMain: 2, monthLight: 7, monthMain: 5, repeatPenalty: 180, minute: 3, quality: 0, useStock: 1.5 },
};

/** Small, fast, repeatable random numbers. The same seed always gives the same plan. */
export function randomFrom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Everything about one recipe in one meal slot that the search needs. */
interface Option {
  recipe: Recipe;
  /** Nutrients per person, back to back. */
  nutrients: Float64Array;
  foods: Int32Array;
  grams: Float64Array;
  family: string;
}

interface Cell {
  day: number;
  week: number;
  slot: Slot;
  options: Option[] | null;
  /** Index into options, or a fixed option for locked meals. */
  choice: number;
  fixed: Option | null;
}

const SEAFOOD = new Set(['salmon', 'tilapia', 'shrimp', 'tuna']);
const RED_MEAT = new Set(['beef', 'pork']);
const LEFTOVER_DAYS = 3;

type PlannerInput = AppData;

export function generatePlan(data: PlannerInput, catalog: Catalog, today: string, request: PlanRequest): PlanResult {
  const { settings, members } = data;
  const weights = WEIGHTS[settings.mode];
  const random = randomFrom(request.seed);
  const start = request.start < today ? today : request.start;
  const end = addDays(request.start, request.days);
  const thisWeek = weekOf(today, settings.weekStart);

  // ---- The span to simulate: today through the last day that has, or will have, meals ----
  const logged = loggedMeals(data);
  let lastDate = addDays(end, -1);
  for (const [date, day] of Object.entries(data.days)) {
    if (date > lastDate && SLOTS.some((s) => day[s]?.recipeId)) lastDate = date;
  }
  const lastWeek = Math.min(6, Math.floor(daysBetween(thisWeek, lastDate) / 7));
  const horizon = Math.max(1, daysBetween(today, addDays(thisWeek, (lastWeek + 1) * 7)));
  const weekCount = lastWeek + 1;

  // ---- Foods ----
  const foodIndex = new Map<string, number>();
  const foods: { ingredient: Ingredient; packs: PricedPackage[]; usual: number; lots: StockLot[]; seasoning: boolean }[] = [];
  const indexOf = (id: string) => {
    let i = foodIndex.get(id);
    if (i === undefined) {
      i = foods.length;
      foodIndex.set(id, i);
      foods.push({
        ingredient: catalog.ingredients.get(id)!, packs: shoppablePacks(catalog, id), usual: usualCentsPerGram(catalog, id), lots: [], seasoning: false,
      });
    }
    return i;
  };
  for (const lot of data.lots) {
    const expires = daysBetween(today, lot.expires);
    if (lot.grams <= 0 || expires < 0 || !catalog.ingredients.has(lot.ingredientId)) continue;
    foods[indexOf(lot.ingredientId)]!.lots.push({ grams: lot.grams, expires, centsPerGram: lot.centsPerGram, location: lot.location });
  }

  const makeOption = (recipe: Recipe, slot: Slot, subs?: Record<string, string>): Option => {
    const items = recipeItems(recipe, settings, subs);
    const base = recipeNutrients(recipe, items);
    const nutrients = new Float64Array(members.length * NUTRIENTS.length);
    let servings = 0;
    members.forEach((m, mi) => {
      const portion = portionFor(m, slot, base[N.kcal]!);
      servings += portion;
      for (let n = 0; n < NUTRIENTS.length; n++) nutrients[mi * NUTRIENTS.length + n] = base[n]! * portion;
    });
    const byFood = new Map<number, number>();
    for (const item of items) {
      const i = indexOf(item.id);
      byFood.set(i, (byFood.get(i) ?? 0) + (item.grams * servings) / foods[i]!.ingredient.edible);
    }
    return {
      recipe, nutrients, foods: Int32Array.from(byFood.keys()), grams: Float64Array.from(byFood.values()),
      family: proteinFamily(mainProtein(recipe, catalog)),
    };
  };

  // ---- Allowed recipes for each kind of meal ----
  const optionsBySlot = {} as Record<Slot, Option[]>;
  const thinSlots: Slot[] = [];
  for (const slot of SLOTS) {
    const allowed = [...catalog.recipes.values()].filter((r) => r.slots.includes(slot) && recipeAllowed(catalog, r));
    if (allowed.length < 3) thinSlots.push(slot);
    optionsBySlot[slot] = allowed.map((r) => makeOption(r, slot));
  }

  // ---- The meal grid ----
  const cells: Cell[] = [];
  const open: number[] = [];
  for (let day = 0; day < horizon; day++) {
    const date = addDays(today, day);
    const week = Math.floor(daysBetween(thisWeek, date) / 7);
    for (const slot of SLOTS) {
      const existing = data.days[date]?.[slot];
      const isLogged = logged.has(mealKey(date, slot));
      const inRange = date >= start && date < end;
      const keep = !inRange || isLogged || existing?.locked || existing?.status === 'out';
      if (keep) {
        const recipe = existing?.recipeId && existing.status === 'planned' ? catalog.recipes.get(existing.recipeId) : undefined;
        if (!recipe) continue;
        const fixed = makeOption(recipe, slot, existing!.subs);
        // Food already eaten counts toward the week's nutrition but no longer needs buying.
        if (isLogged) Object.assign(fixed, { foods: new Int32Array(0), grams: new Float64Array(0) });
        cells.push({ day, week, slot, options: null, choice: -1, fixed });
      } else if (optionsBySlot[slot].length) {
        open.push(cells.length);
        cells.push({ day, week, slot, options: optionsBySlot[slot], choice: Math.floor(random() * optionsBySlot[slot].length), fixed: null });
      }
    }
  }
  if (!open.length) return { meals: [], thinSlots, score: 0 };

  const optionAt = (c: Cell): Option => c.fixed ?? c.options![c.choice]!;

  // ---- Shopping trips and earlier spending ----
  const trips: Trip[] = [];
  const tripWeek: number[] = [];
  const costcoDone = data.purchases.some((p) => p.store === 'costco' && weekOf(p.date, settings.weekStart) === thisWeek);
  for (let w = 0; w < weekCount; w++) {
    if (!cells.some((c) => c.week === w && optionAt(c).foods.length)) continue;
    const weekStart = addDays(thisWeek, w * 7);
    tripWeek.push(w);
    trips.push({
      day: Math.max(0, daysBetween(today, weekStart)),
      costco: isCostcoWeek(data, weekStart) && !(w === 0 && costcoDone && settings.stores.walmart),
      walmart: settings.stores.walmart,
    });
  }
  /** Confirmed spending by week, starting three weeks back. */
  const spent = new Float64Array(weekCount + 3);
  for (const p of data.purchases) {
    const w = Math.floor(daysBetween(thisWeek, p.date) / 7) + 3;
    if (w >= 0 && w < spent.length) spent[w]! += groceryTotal(p);
  }
  const tax = 1 + settings.groceryTaxPct / 100;
  const rules: StockRules = { mode: settings.mode, maxSupplyDays: settings.maxSupplyWeeks * 7 };

  // ---- Running totals the search updates as it goes ----
  const demand = foods.map(() => new Float64Array(horizon));
  const P = members.length;
  const K = NUTRIENTS.length;
  const intake = Array.from({ length: weekCount }, () => new Float64Array(P * K));
  /** Share of a full day's food planned in each week, in days. */
  const covered = new Float64Array(weekCount);
  const apply = (c: Cell, o: Option, sign: number) => {
    const total = intake[c.week]!;
    for (let i = 0; i < total.length; i++) total[i]! += o.nutrients[i]! * sign;
    for (let i = 0; i < o.foods.length; i++) demand[o.foods[i]!]![c.day]! += o.grams[i]! * sign;
  };
  for (const c of cells) {
    apply(c, optionAt(c), 1);
    covered[c.week]! += SLOT_SHARE[c.slot];
  }

  const simulate = (f: number): StockResult => {
    const food = foods[f]!;
    return simulateStock(food.ingredient, demand[f]!, food.lots, trips, food.packs, food.usual, rules);
  };
  const stock = foods.map((_, f) => simulate(f));

  // ---- Scoring ----
  const targets = members.map(targetsFor);
  const essential = ESSENTIAL.map((key) => N[key]);
  const nutritionScore = (week: number): number => {
    const days = covered[week]!;
    if (days <= 0) return 0;
    const total = intake[week]!;
    let score = 0;
    for (let p = 0; p < P; p++) {
      const t = targets[p]!;
      for (const n of essential) {
        const floor = t.floor[n]! * days;
        // Aim a little above the target so rounding never leaves anyone short. Calories follow portions already.
        const gap = 1 - total[p * K + n]! / (floor * (n === N.kcal ? 0.97 : 1.02));
        if (gap > 0) score += 1500 + 60000 * gap + 200000 * gap * gap;
      }
      const sodium = total[p * K + N.sodium]! / (t.sodiumLimit * days * 0.98) - 1;
      if (sodium > 0) score += 250 + 14000 * sodium;
      const satFat = total[p * K + N.satFat]! / (t.satFatLimit * days * 0.98) - 1;
      if (satFat > 0) score += 250 + 9000 * satFat;
      const iron = total[p * K + N.iron]! / (t.ironLimit * days) - 1;
      if (iron > 0) score += 20000 * iron;
    }
    return score * Math.min(1, days / 7);
  };

  const cellsOfWeek = Array.from({ length: weekCount }, (_, w) => cells.filter((c) => c.week === w));
  const noSeafood = !optionsBySlot.dinner.some((o) => SEAFOOD.has(o.family));
  const favorites = new Set(settings.favoriteRecipes);
  const mealScore = (week: number): number => {
    let score = 0;
    const counts = new Map<string, number>();
    const cooked = new Map<string, number>();
    const families = new Map<string, number>();
    let seafood = 0;
    let red = 0;
    const list = cellsOfWeek[week]!;
    for (const c of list) {
      const { recipe, family } = optionAt(c);
      const light = c.slot === 'breakfast' || c.slot === 'snack';
      const n = (counts.get(recipe.id) ?? 0) + 1;
      counts.set(recipe.id, n);
      if (n > (light ? weights.repeatsLight : weights.repeatsMain)) score += weights.repeatPenalty * (light ? 0.7 : 1.5);
      if (favorites.has(recipe.id) && n <= 2) score -= 120;
      score -= weights.quality * (recipe.quality - 3) * (light ? 0.5 : 1);
      // Cooking once and eating twice within three days counts as one session.
      const last = cooked.get(recipe.id);
      if (recipe.batch && last !== undefined && c.day - last <= LEFTOVER_DAYS) score += weights.minute * 3;
      else {
        score += weights.minute * recipe.active;
        cooked.set(recipe.id, c.day);
      }
      if (!light) {
        const f = (families.get(family) ?? 0) + 1;
        families.set(family, f);
        if (f > 4) score += 130;
        if (SEAFOOD.has(family)) seafood++;
        if (RED_MEAT.has(family) && ++red > 4) score += 110;
      }
    }
    // Two seafood meals a week, as the Dietary Guidelines suggest, when the household eats it.
    if (!noSeafood && list.length >= 24 && seafood < 2) score += 260 * (2 - seafood);
    return score;
  };
  /** Keeps the same dish from coming back week after week. */
  const monthShare = Math.min(1, Math.max(0.5, cells.length / 112));
  const repeatScore = (): number => {
    const counts = new Map<string, number>();
    let score = 0;
    for (const c of cells) {
      const light = c.slot === 'breakfast' || c.slot === 'snack';
      const id = optionAt(c).recipe.id;
      const n = (counts.get(id) ?? 0) + 1;
      counts.set(id, n);
      const extra = n - (light ? weights.monthLight : weights.monthMain) * monthShare;
      if (extra > 0) score += weights.repeatPenalty * (light ? 0.2 : 0.35) * extra;
    }
    return score;
  };

  const moneyScore = (): number => {
    let score = 0;
    const weekly = new Float64Array(weekCount);
    const freezer = new Float64Array(trips.length);
    for (let f = 0; f < stock.length; f++) {
      const s = stock[f]!;
      let checkout = 0;
      let waste = 0;
      for (let t = 0; t < trips.length; t++) {
        checkout += s.checkout[t]!;
        waste += s.waste[t]!;
        weekly[tripWeek[t]!]! += s.checkout[t]! * tax;
      }
      // Food left over that will really be eaten is not a cost of this plan.
      score += weights.cost * (checkout - 0.85 * s.endUsefulCents) + 0.6 * waste - weights.useStock * s.fromStockCents;
      for (const row of s.litres) if (row.location === 'freezer') for (let t = 0; t < trips.length; t++) freezer[t]! += row.byTrip[t]!;
    }
    for (let w = 0; w < weekCount; w++) {
      let rolling = 0;
      for (let back = 0; back < 4; back++) {
        rolling += spent[w + 3 - back]!;
        if (w - back >= 0) rolling += weekly[w - back]!;
      }
      score += weights.overTarget * Math.max(0, rolling - settings.fourWeekTargetCents);
      score += weights.overUpper * Math.max(0, rolling - settings.fourWeekUpperCents);
      if (!settings.flexibleWeekly) score += 3 * Math.max(0, weekly[w]! + spent[w + 3]! - settings.weeklyMaxCents);
    }
    for (const litres of freezer) score += 40 * Math.max(0, litres - settings.freezerLitres);
    return score;
  };

  const nutritionBy = cellsOfWeek.map((_, w) => nutritionScore(w));
  const mealBy = cellsOfWeek.map((_, w) => mealScore(w));
  let repeats = repeatScore();
  let money = moneyScore();
  const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
  let score = sum(nutritionBy) + sum(mealBy) + repeats + money;

  /** Tries new choices for some cells and keeps them if the score allows. */
  const attempt = (changes: { cell: Cell; choice: number }[], limit: number): boolean => {
    const before = changes.map((ch) => ch.cell.choice);
    const weeksHit = [...new Set(changes.map((ch) => ch.cell.week))];
    const foodsHit = new Set<number>();
    for (const { cell, choice } of changes) {
      const old = optionAt(cell);
      apply(cell, old, -1);
      cell.choice = choice;
      const next = optionAt(cell);
      apply(cell, next, 1);
      for (const f of old.foods) foodsHit.add(f);
      for (const f of next.foods) foodsHit.add(f);
    }
    const oldNutrition = weeksHit.map((w) => nutritionBy[w]!);
    const oldMeal = weeksHit.map((w) => mealBy[w]!);
    for (const w of weeksHit) {
      nutritionBy[w] = nutritionScore(w);
      mealBy[w] = mealScore(w);
    }
    const newRepeats = repeatScore();
    const cheap = sum(nutritionBy) + sum(mealBy) + newRepeats;
    // Money can shift by a few dollars per swap at most, so hopeless changes skip the shopping simulation.
    if (cheap + money - 6000 < limit) {
      const oldStock: [number, StockResult][] = [];
      for (const f of foodsHit) {
        // Clear the tiny residue left by adding and subtracting the same amounts.
        const row = demand[f]!;
        for (let d = 0; d < horizon; d++) if (row[d]! < 1e-6) row[d] = 0;
        oldStock.push([f, stock[f]!]);
        stock[f] = simulate(f);
      }
      const newMoney = moneyScore();
      const newScore = cheap + newMoney;
      if (newScore <= limit) {
        score = newScore;
        money = newMoney;
        repeats = newRepeats;
        return true;
      }
      for (const [f, s] of oldStock) stock[f] = s;
    }
    changes.forEach(({ cell }, i) => {
      apply(cell, optionAt(cell), -1);
      cell.choice = before[i]!;
      apply(cell, optionAt(cell), 1);
    });
    weeksHit.forEach((w, i) => {
      nutritionBy[w] = oldNutrition[i]!;
      mealBy[w] = oldMeal[i]!;
    });
    return false;
  };

  // ---- Search ----
  const tries = Math.round((request.effort ?? 1) * (1500 + open.length * 75));
  let best = score;
  let bestChoices = cells.map((c) => c.choice);
  for (let i = 0; i < tries; i++) {
    const heat = 900 * (1 - i / tries) ** 2.2;
    const limit = score - heat * Math.log(1 - random());
    const cell = cells[open[Math.floor(random() * open.length)]!]!;
    const roll = random();
    const changes: { cell: Cell; choice: number }[] = [];
    if (roll < 0.18) {
      // Trade places with another meal of the same kind.
      const other = cells[open[Math.floor(random() * open.length)]!]!;
      if (other.slot !== cell.slot || other.choice === cell.choice) continue;
      changes.push({ cell, choice: other.choice }, { cell: other, choice: cell.choice });
    } else if (roll < 0.32) {
      // Repeat a nearby meal to use up its ingredients and save a cooking session.
      const other = cells[open[Math.floor(random() * open.length)]!]!;
      if (other.week !== cell.week || other === cell) continue;
      const id = optionAt(other).recipe.id;
      const choice = cell.options!.findIndex((o) => o.recipe.id === id);
      if (choice < 0 || choice === cell.choice) continue;
      changes.push({ cell, choice });
    } else {
      const choice = Math.floor(random() * cell.options!.length);
      if (choice === cell.choice) continue;
      changes.push({ cell, choice });
    }
    if (attempt(changes, limit) && score < best - 0.01) {
      best = score;
      bestChoices = cells.map((c) => c.choice);
    }
  }
  // Return to the best plan seen, then polish: no single change may improve it.
  const restore = cells.flatMap((cell, i) => (cell.options && cell.choice !== bestChoices[i] ? [{ cell, choice: bestChoices[i]! }] : []));
  if (restore.length) attempt(restore, Infinity);
  const polish = Math.min(open.length, 28);
  for (let i = 0; i < polish; i++) {
    const cell = cells[open[Math.floor(random() * open.length)]!]!;
    for (let choice = 0; choice < cell.options!.length; choice++) {
      if (choice !== cell.choice) attempt([{ cell, choice }], score - 0.01);
    }
  }

  return {
    thinSlots,
    score,
    meals: open.map((i) => {
      const cell = cells[i]!;
      const date = addDays(today, cell.day);
      return {
        date, slot: cell.slot,
        meal: { id: `${date}-${cell.slot}`, recipeId: optionAt(cell).recipe.id, status: 'planned' as const, locked: false },
      };
    }),
  };
}
