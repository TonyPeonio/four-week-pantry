import { FROZEN_VERSION } from '../data/ingredients.ts';
import { mainProtein, proteinFamily, recipeAllowed, recipeItems, recipeNutrients, usualCentsPerGram, type Catalog } from './catalog.ts';
import { setMeal, setSmallPack } from './commands.ts';
import { addDays, daysBetween, longDay, shortDate, weekOf } from './dates.ts';
import { ESSENTIAL, N, addScaled, portionFor, targetsFor, zeroNutrients } from './nutrition.ts';
import { householdServings, loggedMeals, mealKey, project, purchasedGrams, type Projection } from './shopping.ts';
import { nutritionFor, type NutritionSummary } from './weekNutrition.ts';
import { SLOTS, type AppData, type NutrientKey, type Recipe, type Slot } from './types.ts';

/**
 * Practical ways to spend less. Every idea is tried on a copy of the real plan: its saving is the exact change in the
 * projected four-week total, and it is thrown away if anyone would fall short on an essential nutrient because of it.
 */

export type IdeaKind = 'protein' | 'stock' | 'frozen' | 'reuse' | 'smaller' | 'batch' | 'meal';

export type Change =
  | { type: 'meal'; date: string; slot: Slot; recipeId: string }
  | { type: 'frozen'; from: string; to: string; meals: { date: string; slot: Slot }[] }
  | { type: 'smaller'; weekStart: string; ingredientId: string };

export interface SavingIdea {
  id: string;
  kind: IdeaKind;
  title: string;
  detail: string;
  savingCents: number;
  minutesSaved: number;
  /** Average change per person in each meal that changes. Empty when the food itself stays the same. */
  nutrition: { key: NutrientKey; change: number }[];
  change: Change;
}

export function applyChange(data: AppData, change: Change): AppData {
  if (change.type === 'meal') return setMeal(data, change.date, change.slot, { recipeId: change.recipeId });
  if (change.type === 'smaller') return setSmallPack(data, change.weekStart, change.ingredientId, true);
  return change.meals.reduce((d, m) => {
    const subs = { ...d.days[m.date]?.[m.slot]?.subs, [change.from]: change.to };
    return setMeal(d, m.date, m.slot, { subs });
  }, data);
}

const WINDOW_WEEKS = 4;
const windowCost = (p: Projection) => p.weeks.slice(0, WINDOW_WEEKS).reduce((sum, w) => sum + w.totalCents, 0);

/** True when nobody loses ground on a nutrient they need. */
export function keepsNutrition(before: NutritionSummary, after: NutritionSummary): boolean {
  return after.members.every((m, i) => {
    const was = before.members[i]!;
    return ESSENTIAL.every((key) => {
      const now = m.perDay[N[key]]! / m.target[N[key]]!;
      const then = was.perDay[N[key]]! / was.target[N[key]]!;
      return !m.short.some((s) => s.key === key) || now >= then - 0.001;
    });
  });
}

/** What a changed meal gives the average person, compared with before. */
export function mealDifference(before: AppData, after: AppData, catalog: Catalog, change: Change): SavingIdea['nutrition'] {
  if (change.type === 'smaller') return [];
  const meals = change.type === 'meal' ? [change] : change.meals;
  const total = zeroNutrients();
  for (const { date, slot } of meals) {
    for (const [data, sign] of [[after, 1], [before, -1]] as const) {
      const meal = data.days[date]![slot]!;
      const recipe = catalog.recipes.get(meal.recipeId!)!;
      const base = recipeNutrients(recipe, recipeItems(recipe, data.settings, meal.subs));
      for (const m of data.members) addScaled(total, base, (sign * portionFor(m, slot, base[N.kcal]!)) / data.members.length / meals.length);
    }
  }
  const row = (key: NutrientKey) => ({ key, change: total[N[key]]! });
  // The biggest loss among the other essentials, when it is at least a twentieth of a day's need.
  const need = (key: NutrientKey) => before.members.reduce((sum, m) => sum + targetsFor(m).floor[N[key]]!, 0) / before.members.length;
  const worst = ESSENTIAL.filter((key) => !REPORTED.includes(key)).map((key) => ({ key, share: total[N[key]]! / need(key) })).sort((a, b) => a.share - b.share)[0]!;
  return [...REPORTED, ...(worst.share <= -0.05 ? [worst.key] : [])].map(row);
}

const REPORTED: readonly NutrientKey[] = ['kcal', 'protein', 'fiber'];
const MIN_SAVING = 100;

export function findSavings(data: AppData, catalog: Catalog, today: string, tries = 90): SavingIdea[] {
  const { settings } = data;
  const thisWeek = weekOf(today, settings.weekStart);
  const end = addDays(thisWeek, WINDOW_WEEKS * 7);
  const before = project(data, catalog, today);
  const baseCost = windowCost(before);
  const weeks = [0, 1, 2, 3].map((w) => addDays(thisWeek, w * 7));
  const weekNutrition = new Map(weeks.map((w) => [w, nutritionFor(data, catalog, w, 7)]));
  const logged = loggedMeals(data);

  const open: { date: string; slot: Slot; recipe: Recipe }[] = [];
  for (let date = today; date < end; date = addDays(date, 1)) {
    for (const slot of SLOTS) {
      const meal = data.days[date]?.[slot];
      const recipe = meal?.recipeId ? catalog.recipes.get(meal.recipeId) : undefined;
      if (recipe && meal!.status === 'planned' && !meal!.locked && !logged.has(mealKey(date, slot))) open.push({ date, slot, recipe });
    }
  }
  if (!open.length) return [];

  // Food left unused by the plan is nearly free to a recipe that needs it.
  const spare = new Map<string, number>();
  for (const [id, r] of before.results) spare.set(id, r.endGrams + r.wasteGrams);
  const frozenAtHome = new Set(data.lots.filter((l) => l.location === 'freezer' && l.grams > 0 && l.expires >= today).map((l) => l.ingredientId));
  const roughCost = new Map<string, number>();
  const cost = (recipe: Recipe, slot: Slot): number => {
    const key = `${recipe.id}|${slot}`;
    let value = roughCost.get(key);
    if (value === undefined) {
      const items = recipeItems(recipe, settings);
      value = 0;
      for (const [id, grams] of purchasedGrams(catalog, items, householdServings(data.members, slot, recipe, items))) {
        value += Math.max(0, grams - (spare.get(id) ?? 0)) * usualCentsPerGram(catalog, id);
      }
      roughCost.set(key, value);
    }
    return value;
  };

  type Candidate = { rank: number; change: Change; weeks: string[]; describe: () => Pick<SavingIdea, 'kind' | 'title' | 'detail' | 'minutesSaved'> };
  const swaps: Candidate[] = [];
  const others: Candidate[] = [];
  const allowed = [...catalog.recipes.values()].filter((r) => recipeAllowed(catalog, r));

  for (const { date, slot, recipe } of open) {
    const week = weekOf(date, settings.weekStart);
    const when = `${longDay(date)}, ${shortDate(date)}`;
    const sameWeek = open.filter((o) => weekOf(o.date, settings.weekStart) === week && o.recipe.id !== recipe.id);
    for (const alt of allowed) {
      if (alt.id === recipe.id || !alt.slots.includes(slot)) continue;
      const rank = cost(recipe, slot) - cost(alt, slot);
      // Cooking this dish within three days of the same one turns two sessions into one.
      const twin = alt.batch ? sameWeek.find((o) => o.recipe.id === alt.id && Math.abs(daysBetween(o.date, date)) <= 3) : undefined;
      if (rank < (twin ? 50 : 150)) continue;
      swaps.push({
        rank: rank + (twin ? 150 : 0),
        change: { type: 'meal', date, slot, recipeId: alt.id },
        weeks: [week],
        describe: () => {
          const from = proteinFamily(mainProtein(recipe, catalog));
          const to = proteinFamily(mainProtein(alt, catalog));
          const freezer = alt.items.find((i) => frozenAtHome.has(i.id) && (spare.get(i.id) ?? 0) > i.grams && i.grams >= 60);
          const leftover = alt.items.find((i) => (spare.get(i.id) ?? 0) > i.grams * 2 && i.grams >= 40 && !recipe.items.some((r) => r.id === i.id));
          const base = `${when} ${slot}: replaces ${recipe.name}.`;
          const minutesSaved = twin ? recipe.active : Math.max(0, recipe.active - alt.active);
          if (freezer) {
            return { kind: 'stock', minutesSaved, title: `Use your freezer: ${alt.name}`, detail: `${base} Uses food you have: ${catalog.ingredients.get(freezer.id)!.name.toLowerCase()}.` };
          }
          if (twin) return { kind: 'batch', minutesSaved, title: `Cook ${alt.name} once, eat it twice`, detail: `${base} You are already making it on ${longDay(twin.date)}, so both meals take one session.` };
          if (leftover) return { kind: 'reuse', minutesSaved, title: `Finish what you buy: ${alt.name}`, detail: `${base} Uses what would be left over: ${catalog.ingredients.get(leftover.id)!.name.toLowerCase()}.` };
          if (from !== to && slot !== 'breakfast' && slot !== 'snack') return { kind: 'protein', minutesSaved, title: `Switch ${from === 'none' ? 'the main' : from} for ${to === 'none' ? 'a vegetable main' : to}: ${alt.name}`, detail: base };
          return { kind: 'meal', minutesSaved, title: `Choose ${alt.name} instead`, detail: base };
        },
      });
    }
  }

  for (const [from, to] of Object.entries(FROZEN_VERSION)) {
    if (settings.excludedIngredients.includes(to)) continue;
    const meals = open.filter((o) => recipeItems(o.recipe, settings, data.days[o.date]![o.slot]!.subs).some((i) => i.id === from));
    if (!meals.length) continue;
    const food = catalog.ingredients.get(to)!.name.split(',')[0]!.toLowerCase();
    others.push({
      rank: 0,
      change: { type: 'frozen', from, to, meals: meals.map(({ date, slot }) => ({ date, slot })) },
      weeks: [...new Set(meals.map((m) => weekOf(m.date, settings.weekStart)))],
      describe: () => ({
        kind: 'frozen', minutesSaved: 0, title: `Use frozen ${food} in place of fresh`,
        detail: `Changes ${meals.length} ${meals.length === 1 ? 'meal' : 'meals'}. Frozen produce is comparable in nutrition and does not spoil in a week.`,
      }),
    });
  }

  for (const week of before.weeks.slice(0, WINDOW_WEEKS)) {
    for (const item of week.items) {
      const smallest = catalog.packsOf.get(item.ingredient.id)!.filter((p) => settings.stores[p.store as 'costco' | 'walmart'] ?? true).reduce((a, b) => (b.grams < a.grams ? b : a));
      if (smallest.id === item.pack.id || item.grams - item.neededNow < smallest.grams * 0.5) continue;
      const more = Math.round((smallest.centsPerGram / item.pack.centsPerGram - 1) * 100);
      others.push({
        rank: 0,
        change: { type: 'smaller', weekStart: week.weekStart, ingredientId: item.ingredient.id },
        weeks: [],
        describe: () => ({
          kind: 'smaller', minutesSaved: 0, title: `Buy a smaller package of ${item.ingredient.name.toLowerCase()}`,
          detail: `Week of ${shortDate(week.weekStart)}: ${smallest.label} instead of ${item.pack.label}.${more > 0 ? ` It costs ${more}% more per pound, so this frees up cash now rather than saving over time.` : ''}`,
        }),
      });
    }
  }

  swaps.sort((a, b) => b.rank - a.rank);
  // Try the best few for each meal, so one expensive dinner cannot crowd out every other idea.
  const perMeal = new Map<string, number>();
  const shortlist = swaps.filter((c) => {
    const key = c.change.type === 'meal' ? mealKey(c.change.date, c.change.slot) : '';
    const n = perMeal.get(key) ?? 0;
    perMeal.set(key, n + 1);
    return n < 3;
  }).slice(0, tries);

  const ideas: SavingIdea[] = [];
  for (const candidate of [...others, ...shortlist]) {
    const changed = applyChange(data, candidate.change);
    const savingCents = baseCost - windowCost(project(changed, catalog, today));
    if (savingCents < MIN_SAVING) continue;
    if (!candidate.weeks.every((w) => keepsNutrition(weekNutrition.get(w)!, nutritionFor(changed, catalog, w, 7)))) continue;
    ideas.push({
      id: JSON.stringify(candidate.change), savingCents, change: candidate.change, ...candidate.describe(),
      nutrition: mealDifference(data, changed, catalog, candidate.change),
    });
  }

  // Best first, with a mix of approaches and one idea per meal.
  ideas.sort((a, b) => b.savingCents - a.savingCents);
  const usedMeals = new Set<string>();
  const usedRecipes = new Set<string>();
  const perKind = new Map<IdeaKind, number>();
  return ideas.filter((idea) => {
    const n = perKind.get(idea.kind) ?? 0;
    if (n >= 2) return false;
    if (idea.change.type === 'meal') {
      const meal = mealKey(idea.change.date, idea.change.slot);
      if (usedMeals.has(meal) || usedRecipes.has(idea.change.recipeId)) return false;
      usedMeals.add(meal);
      usedRecipes.add(idea.change.recipeId);
    }
    perKind.set(idea.kind, n + 1);
    return true;
  }).slice(0, 8);
}
