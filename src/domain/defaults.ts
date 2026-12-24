import type { AppData, Member, Settings } from './types.ts';
import { weekday } from './dates.ts';

export const SCHEMA_VERSION = 1;
export const LITRES_PER_CUBIC_FOOT = 28.3168;

/** Placeholder people. The first-run screen asks the household to replace them with its own details. */
export const DEFAULT_MEMBERS: readonly Member[] = [
  { id: 'm1', name: 'Person 1', sex: 'male', age: 38, heightCm: 178, weightKg: 80, activity: 'light', goal: 'maintain' },
  { id: 'm2', name: 'Person 2', sex: 'female', age: 37, heightCm: 165, weightKg: 66, activity: 'light', goal: 'maintain' },
  { id: 'm3', name: 'Person 3', sex: 'female', age: 12, heightCm: 151, weightKg: 43, activity: 'light', goal: 'maintain' },
];

export function defaultSettings(today: string): Settings {
  return {
    weeklyMinCents: 22500,
    weeklyMaxCents: 25000,
    fourWeekTargetCents: 90000,
    fourWeekUpperCents: 100000,
    annualMinCents: 1170000,
    annualMaxCents: 1300000,
    flexibleWeekly: true,
    mode: 'balanced',
    // The first plan then covers seven full days. It can be changed at any time.
    weekStart: weekday(today),
    stores: { costco: true, walmart: true },
    costcoEveryWeeks: 2,
    costcoAnchor: today,
    avoid: [],
    excludedIngredients: [],
    excludedRecipes: [],
    favoriteRecipes: [],
    freezerLitres: Math.round(3.5 * LITRES_PER_CUBIC_FOOT),
    fridgeLitres: Math.round(8 * LITRES_PER_CUBIC_FOOT),
    pantryLitres: Math.round(8 * LITRES_PER_CUBIC_FOOT),
    maxSupplyWeeks: 12,
    groceryTaxPct: 0,
    units: 'us',
  };
}

export function emptyData(today: string): AppData {
  return {
    schemaVersion: SCHEMA_VERSION,
    createdOn: today,
    onboarded: false,
    demo: false,
    settings: defaultSettings(today),
    members: DEFAULT_MEMBERS.map((m) => ({ ...m })),
    customRecipes: [], customPackages: [], prices: {}, days: {}, purchases: [], lots: [], events: [], foodLogs: [],
    ticked: {}, costcoWeeks: {}, smallPacks: {},
  };
}
