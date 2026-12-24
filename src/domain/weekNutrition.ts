import { recipeItems, recipeNutrients, type Catalog } from './catalog.ts';
import { addDays } from './dates.ts';
import { ESSENTIAL, N, SLOT_SHARE, addScaled, portionFor, targetsFor, zeroNutrients } from './nutrition.ts';
import { mealKey } from './shopping.ts';
import { SLOTS, type AppData, type NutrientKey } from './types.ts';

export interface MemberNutrition {
  memberId: string;
  /** Average per day of planned food, in NUTRIENTS order. */
  perDay: number[];
  target: number[];
  /** Essential nutrients below their target, lowest first. */
  short: { key: NutrientKey; share: number }[];
  overSodium: boolean;
  overSatFat: boolean;
}

export interface NutritionSummary {
  /** Days' worth of food planned or eaten in the period. */
  days: number;
  members: MemberNutrition[];
  adequate: boolean;
}

/** Rounding of portions can move a total by a hair; anything under half a percent is not a real gap. */
const TOLERANCE = 0.995;
/** Calories follow rounded portions, so they are allowed to land within three percent. */
const KCAL_TOLERANCE = 0.97;

/**
 * Average daily nutrition for a run of days, from food eaten where it was logged and from the plan elsewhere.
 * Meals marked as eating out are left out of both the food and the targets.
 */
export function nutritionFor(data: AppData, catalog: Catalog, start: string, days: number): NutritionSummary {
  const logs = new Map(data.foodLogs.map((l) => [mealKey(l.date, l.slot), l]));
  const totals = new Map(data.members.map((m) => [m.id, zeroNutrients()]));
  const share = new Map(data.members.map((m) => [m.id, 0]));
  let covered = 0;
  for (let d = 0; d < days; d++) {
    const date = addDays(start, d);
    for (const slot of SLOTS) {
      const log = logs.get(mealKey(date, slot));
      if (log) {
        covered += SLOT_SHARE[slot];
        for (const m of data.members) {
          const eaten = log.nutrients[m.id];
          if (!eaten) continue;
          addScaled(totals.get(m.id)!, eaten, 1);
          share.set(m.id, share.get(m.id)! + SLOT_SHARE[slot]);
        }
        continue;
      }
      const meal = data.days[date]?.[slot];
      const recipe = meal?.recipeId && meal.status === 'planned' ? catalog.recipes.get(meal.recipeId) : undefined;
      if (!recipe) continue;
      covered += SLOT_SHARE[slot];
      const base = recipeNutrients(recipe, recipeItems(recipe, data.settings, meal!.subs));
      for (const m of data.members) {
        addScaled(totals.get(m.id)!, base, portionFor(m, slot, base[N.kcal]!));
        share.set(m.id, share.get(m.id)! + SLOT_SHARE[slot]);
      }
    }
  }
  const members = data.members.map((m): MemberNutrition => {
    const dayShare = share.get(m.id)!;
    const targets = targetsFor(m);
    const perDay = totals.get(m.id)!.map((v) => (dayShare > 0 ? v / dayShare : 0));
    const short = dayShare > 0
      ? ESSENTIAL.map((key) => ({ key, share: perDay[N[key]]! / targets.floor[N[key]]! }))
        .filter((s) => s.share < (s.key === 'kcal' ? KCAL_TOLERANCE : TOLERANCE))
        .sort((a, b) => a.share - b.share)
      : [];
    return {
      memberId: m.id, perDay, target: targets.floor, short,
      overSodium: perDay[N.sodium]! > targets.sodiumLimit * 1.005,
      overSatFat: perDay[N.satFat]! > targets.satFatLimit * 1.005,
    };
  });
  return { days: covered, members, adequate: covered > 0 && members.every((m) => m.short.length === 0) };
}
