import raw from '../data/nutrients.generated.json' with { type: 'json' };
import type { Member, NutrientKey, Slot } from './types.ts';

export const NUTRIENTS = raw.nutrients as NutrientKey[];
export const N = Object.fromEntries(NUTRIENTS.map((key, i) => [key, i])) as Record<NutrientKey, number>;

interface FoodRecord { fdcId: number; source: string; per100g: number[]; notReported?: string[] }
export const FOODS = raw.foods as Record<string, FoodRecord>;

export const NUTRIENT_INFO: Record<NutrientKey, { label: string; unit: string; digits: number }> = {
  kcal: { label: 'Calories', unit: 'kcal', digits: 0 },
  protein: { label: 'Protein', unit: 'g', digits: 0 },
  carbs: { label: 'Carbohydrate', unit: 'g', digits: 0 },
  fat: { label: 'Fat', unit: 'g', digits: 0 },
  satFat: { label: 'Saturated fat', unit: 'g', digits: 0 },
  fiber: { label: 'Fiber', unit: 'g', digits: 0 },
  sodium: { label: 'Sodium', unit: 'mg', digits: 0 },
  calcium: { label: 'Calcium', unit: 'mg', digits: 0 },
  iron: { label: 'Iron', unit: 'mg', digits: 1 },
  potassium: { label: 'Potassium', unit: 'mg', digits: 0 },
  magnesium: { label: 'Magnesium', unit: 'mg', digits: 0 },
  zinc: { label: 'Zinc', unit: 'mg', digits: 1 },
  vitA: { label: 'Vitamin A', unit: 'mcg RAE', digits: 0 },
  vitC: { label: 'Vitamin C', unit: 'mg', digits: 0 },
  vitD: { label: 'Vitamin D', unit: 'mcg', digits: 1 },
  folate: { label: 'Folate', unit: 'mcg DFE', digits: 0 },
  b12: { label: 'Vitamin B12', unit: 'mcg', digits: 1 },
};

/**
 * Nutrients every plan must supply in full. The planner treats a shortfall here as far worse than any overspend,
 * and no saving is ever suggested that would leave one of these short.
 */
export const ESSENTIAL: readonly NutrientKey[] = [
  'kcal', 'protein', 'fiber', 'calcium', 'iron', 'potassium', 'magnesium', 'zinc', 'vitA', 'vitC', 'folate', 'b12',
];

/** Share of each nutrient left after home cooking. Deliberately cautious, so cooked meals are not over-credited. */
const COOKING_RETENTION: Partial<Record<NutrientKey, number>> = {
  vitC: 0.7, folate: 0.75, vitA: 0.9, b12: 0.9, potassium: 0.92, magnesium: 0.95, zinc: 0.95, iron: 0.95,
};
export const RETENTION = NUTRIENTS.map((key) => COOKING_RETENTION[key] ?? 1);

/** Share of the day's calories in each meal. */
export const SLOT_SHARE: Record<Slot, number> = { breakfast: 0.24, lunch: 0.29, dinner: 0.35, snack: 0.12 };

type Band = '1-3' | '4-8' | '9-13' | '14-18' | '19-30' | '31-50' | '51-70' | '71+';
const bandOf = (age: number): Band =>
  age <= 3 ? '1-3' : age <= 8 ? '4-8' : age <= 13 ? '9-13' : age <= 18 ? '14-18' : age <= 30 ? '19-30' : age <= 50 ? '31-50' : age <= 70 ? '51-70' : '71+';

/** Dietary Reference Intakes (RDA or AI) from the National Academies, as [male, female] by age band. */
const DRI: Partial<Record<NutrientKey, Record<Band, [number, number]>>> = {
  fiber: { '1-3': [19, 19], '4-8': [25, 25], '9-13': [31, 26], '14-18': [38, 26], '19-30': [38, 25], '31-50': [38, 25], '51-70': [30, 21], '71+': [30, 21] },
  calcium: { '1-3': [700, 700], '4-8': [1000, 1000], '9-13': [1300, 1300], '14-18': [1300, 1300], '19-30': [1000, 1000], '31-50': [1000, 1000], '51-70': [1000, 1200], '71+': [1200, 1200] },
  iron: { '1-3': [7, 7], '4-8': [10, 10], '9-13': [8, 8], '14-18': [11, 15], '19-30': [8, 18], '31-50': [8, 18], '51-70': [8, 8], '71+': [8, 8] },
  potassium: { '1-3': [2000, 2000], '4-8': [2300, 2300], '9-13': [2500, 2300], '14-18': [3000, 2300], '19-30': [3400, 2600], '31-50': [3400, 2600], '51-70': [3400, 2600], '71+': [3400, 2600] },
  magnesium: { '1-3': [80, 80], '4-8': [130, 130], '9-13': [240, 240], '14-18': [410, 360], '19-30': [400, 310], '31-50': [420, 320], '51-70': [420, 320], '71+': [420, 320] },
  zinc: { '1-3': [3, 3], '4-8': [5, 5], '9-13': [8, 8], '14-18': [11, 9], '19-30': [11, 8], '31-50': [11, 8], '51-70': [11, 8], '71+': [11, 8] },
  vitA: { '1-3': [300, 300], '4-8': [400, 400], '9-13': [600, 600], '14-18': [900, 700], '19-30': [900, 700], '31-50': [900, 700], '51-70': [900, 700], '71+': [900, 700] },
  vitC: { '1-3': [15, 15], '4-8': [25, 25], '9-13': [45, 45], '14-18': [75, 65], '19-30': [90, 75], '31-50': [90, 75], '51-70': [90, 75], '71+': [90, 75] },
  vitD: { '1-3': [15, 15], '4-8': [15, 15], '9-13': [15, 15], '14-18': [15, 15], '19-30': [15, 15], '31-50': [15, 15], '51-70': [15, 15], '71+': [20, 20] },
  folate: { '1-3': [150, 150], '4-8': [200, 200], '9-13': [300, 300], '14-18': [400, 400], '19-30': [400, 400], '31-50': [400, 400], '51-70': [400, 400], '71+': [400, 400] },
  b12: { '1-3': [0.9, 0.9], '4-8': [1.2, 1.2], '9-13': [1.8, 1.8], '14-18': [2.4, 2.4], '19-30': [2.4, 2.4], '31-50': [2.4, 2.4], '51-70': [2.4, 2.4], '71+': [2.4, 2.4] },
};

/** Sodium level above which cutting back lowers disease risk (CDRR). */
const SODIUM_LIMIT: Record<Band, number> = {
  '1-3': 1200, '4-8': 1500, '9-13': 1800, '14-18': 2300, '19-30': 2300, '31-50': 2300, '51-70': 2300, '71+': 2300,
};

const ADULT_ACTIVITY = { low: 1.3, light: 1.45, moderate: 1.6, high: 1.8 } as const;
const BOY_ACTIVITY = { low: 1, light: 1.13, moderate: 1.26, high: 1.42 } as const;
const GIRL_ACTIVITY = { low: 1, light: 1.16, moderate: 1.31, high: 1.56 } as const;

/** Daily calories: Mifflin-St Jeor for adults, National Academies EER equations for children. */
export function calorieNeed(m: Member): number {
  if (m.kcalOverride) return m.kcalOverride;
  const metres = m.heightCm / 100;
  let kcal: number;
  if (m.age < 3) kcal = 89 * m.weightKg - 100 + 20;
  else if (m.age < 19) {
    const growth = m.age < 9 ? 20 : 25;
    kcal = m.sex === 'male'
      ? 88.5 - 61.9 * m.age + BOY_ACTIVITY[m.activity] * (26.7 * m.weightKg + 903 * metres) + growth
      : 135.3 - 30.8 * m.age + GIRL_ACTIVITY[m.activity] * (10 * m.weightKg + 934 * metres) + growth;
  } else {
    const resting = 10 * m.weightKg + 6.25 * m.heightCm - 5 * m.age + (m.sex === 'male' ? 5 : -161);
    kcal = resting * ADULT_ACTIVITY[m.activity];
    if (m.goal === 'lose') kcal = Math.max(kcal - 400, m.sex === 'male' ? 1500 : 1200);
    if (m.goal === 'gain') kcal += 300;
  }
  return Math.round(Math.max(kcal, 800) / 10) * 10;
}

/** Daily protein in grams. Adults aim for 1.2 g/kg, above the 0.8 g/kg minimum; children use their RDA. */
export function proteinNeed(m: Member): number {
  if (m.proteinOverride) return m.proteinOverride;
  if (m.age <= 3) return Math.round(1.05 * m.weightKg);
  if (m.age <= 13) return Math.round(0.95 * m.weightKg);
  if (m.age <= 18) return Math.round(0.85 * m.weightKg);
  // Above a BMI of 27 the extra weight does not raise protein needs in step.
  const weight = Math.min(m.weightKg, 27 * (m.heightCm / 100) ** 2);
  return Math.round(1.2 * weight);
}

export interface Targets {
  /** Amount per day to reach, in NUTRIENTS order; 0 where there is no floor. */
  floor: number[];
  sodiumLimit: number;
  satFatLimit: number;
  ironLimit: number;
}

export function targetsFor(m: Member): Targets {
  const band = bandOf(m.age);
  const kcal = calorieNeed(m);
  const floor = NUTRIENTS.map((key) => {
    if (key === 'kcal') return kcal;
    if (key === 'protein') return proteinNeed(m);
    return DRI[key]?.[band][m.sex === 'male' ? 0 : 1] ?? 0;
  });
  return { floor, sodiumLimit: SODIUM_LIMIT[band], satFatLimit: (kcal * 0.1) / 9, ironLimit: m.age < 14 ? 40 : 45 };
}

export const zeroNutrients = () => new Array<number>(NUTRIENTS.length).fill(0);

export function addScaled(into: number[], values: readonly number[], scale: number) {
  for (let i = 0; i < into.length; i++) into[i]! += values[i]! * scale;
}

/** Nutrients in edible, uncooked food. */
export function nutrientsOf(items: readonly { id: string; grams: number }[], cooked: boolean): number[] {
  const total = zeroNutrients();
  for (const { id, grams } of items) {
    const food = FOODS[id];
    if (food) addScaled(total, food.per100g, grams / 100);
  }
  if (cooked) for (let i = 0; i < total.length; i++) total[i]! *= RETENTION[i]!;
  return total;
}

/** Standard servings that give this person their share of the day's calories, to the nearest twentieth. */
export function portionFor(member: Member, slot: Slot, recipeKcal: number): number {
  if (recipeKcal <= 0) return 1;
  const portion = (calorieNeed(member) * SLOT_SHARE[slot]) / recipeKcal;
  return Math.min(4, Math.max(0.2, Math.round(portion * 20) / 20));
}
