// The whole data model. Money is stored as whole cents, food as grams as purchased (peel, core and all).

export type Slot = 'breakfast' | 'lunch' | 'dinner' | 'snack';
export const SLOTS: readonly Slot[] = ['breakfast', 'lunch', 'dinner', 'snack'];

export type StoreId = 'costco' | 'walmart' | 'other';
export type Mode = 'economy' | 'balanced' | 'premium' | 'pantry';
export type Location = 'pantry' | 'fridge' | 'freezer';

export type NutrientKey =
  | 'kcal' | 'protein' | 'carbs' | 'fat' | 'satFat' | 'fiber' | 'sodium' | 'calcium' | 'iron' | 'potassium'
  | 'magnesium' | 'zinc' | 'vitA' | 'vitC' | 'vitD' | 'folate' | 'b12';

export type Category =
  | 'meat' | 'seafood' | 'eggs' | 'dairy' | 'grains' | 'legumes' | 'nuts' | 'produce' | 'frozenVeg' | 'frozenFruit'
  | 'pantry' | 'other' | 'nonfood';

export type Avoid =
  | 'pork' | 'beef' | 'poultry' | 'fish' | 'shellfish' | 'dairy' | 'egg' | 'gluten' | 'soy' | 'peanut' | 'treenut' | 'sesame';

export interface Ingredient {
  id: string;
  name: string;
  category: Category;
  /** Share of the purchased weight that is eaten (bananas lose their peel). */
  edible: number;
  /** Where this food normally lives once it is home. */
  home: Location;
  /** Safe or good-quality storage time in days for each place it can be kept. */
  life: Partial<Record<Location, number>>;
  /** Litres of storage one kilogram takes up. */
  litresPerKg: number;
  /** Bought fresh on the weekly trip rather than stocked up. */
  fresh?: boolean;
  /** On the list of foods worth checking for bulk savings. */
  bulkPriority?: boolean;
  contains?: Avoid[];
  /** Weight of one piece as purchased, for friendlier amounts. */
  piece?: { grams: number; one: string; many: string };
}

export interface Package {
  id: string;
  ingredientId: string;
  store: StoreId;
  label: string;
  grams: number;
  cents: number;
  bulk?: boolean;
  premium?: boolean;
  /** The estimate was checked against a published late-2026 price; otherwise it is a general estimate. */
  checked?: boolean;
  custom?: boolean;
}

export interface Recipe {
  id: string;
  name: string;
  slots: Slot[];
  /** Edible grams per standard serving, before cooking. */
  items: { id: string; grams: number }[];
  active: number;
  total: number;
  /** 1 to 5: how special the ingredients are. Premium mode leans on it. */
  quality: number;
  /** Cooked at least partly with heat, so heat-sensitive vitamins are discounted. */
  cooked: boolean;
  /** Can be cooked once and eaten again within three days. */
  batch: boolean;
  steps: string[];
  custom?: boolean;
}

export type Sex = 'female' | 'male';
export type Activity = 'low' | 'light' | 'moderate' | 'high';
export type Goal = 'maintain' | 'lose' | 'gain';

export interface Member {
  id: string;
  name: string;
  sex: Sex;
  age: number;
  heightCm: number;
  weightKg: number;
  activity: Activity;
  goal: Goal;
  /** Set when a person has their own calorie or protein target, for example from a clinician. */
  kcalOverride?: number;
  proteinOverride?: number;
}

export interface Settings {
  weeklyMinCents: number;
  weeklyMaxCents: number;
  fourWeekTargetCents: number;
  fourWeekUpperCents: number;
  annualMinCents: number;
  annualMaxCents: number;
  flexibleWeekly: boolean;
  mode: Mode;
  /** 0 is Sunday. Budget weeks, plan weeks and shopping trips all start on this day. */
  weekStart: number;
  stores: { costco: boolean; walmart: boolean };
  costcoEveryWeeks: number;
  /** A date inside a week that has a Costco trip; other Costco weeks are counted from it. */
  costcoAnchor: string;
  avoid: Avoid[];
  excludedIngredients: string[];
  excludedRecipes: string[];
  favoriteRecipes: string[];
  freezerLitres: number;
  fridgeLitres: number;
  pantryLitres: number;
  /** Longest supply worth keeping on hand, in weeks. */
  maxSupplyWeeks: number;
  groceryTaxPct: number;
  units: 'us' | 'metric';
}

export interface PlannedMeal {
  id: string;
  recipeId: string | null;
  status: 'planned' | 'out';
  locked: boolean;
  /** Ingredient swaps on this one meal, for example fresh broccoli to frozen. */
  subs?: Record<string, string>;
}
export type DayPlan = Partial<Record<Slot, PlannedMeal>>;

export interface PurchaseLine {
  id: string;
  description: string;
  ingredientId: string | null;
  packageId: string | null;
  /** Number of packages. */
  quantity: number;
  /** Total grams across the whole line; 0 when the food is not tracked in the pantry. */
  grams: number;
  /** Price paid for the whole line. */
  cents: number;
  category: Category;
  location: Location;
}

export type PurchaseSource = 'list' | 'manual' | 'receipt' | 'photo';

export interface Purchase {
  id: string;
  date: string;
  store: StoreId;
  lines: PurchaseLine[];
  taxCents: number;
  discountCents: number;
  source: PurchaseSource;
  receiptNumber: string;
  /** SHA-256 of the photo, so the same picture cannot be entered twice. The photo itself is never stored. */
  photoHash: string;
  fingerprint: string;
  confirmedAt: string;
}

export interface Lot {
  id: string;
  ingredientId: string;
  grams: number;
  /** Cents per gram actually paid (or estimated for food already at home). */
  centsPerGram: number;
  acquired: string;
  /** Last day this food should be used. */
  expires: string;
  location: Location;
  purchaseId: string | null;
}

export type EventType = 'purchase' | 'onhand' | 'eaten' | 'used' | 'waste' | 'adjust';

export interface InventoryEvent {
  id: string;
  date: string;
  type: EventType;
  ingredientId: string;
  lotId: string | null;
  /** Positive adds to the pantry, negative takes away. */
  grams: number;
  /** Value of the food moved, always positive. */
  cents: number;
  refId: string | null;
}

export interface FoodLog {
  id: string;
  date: string;
  slot: Slot;
  recipeId: string;
  recipeName: string;
  /** Standard servings eaten by each person. */
  portions: Record<string, number>;
  subs?: Record<string, string>;
  /** What was taken from the pantry, lot by lot, so logging can be undone exactly. */
  taken: { lotId: string; ingredientId: string; grams: number; cents: number }[];
  /** Food the recipe needed that was not recorded in the pantry, valued at estimated prices. */
  untracked: { ingredientId: string; grams: number; cents: number }[];
  /** Nutrients eaten by each person, in the order of NUTRIENTS. */
  nutrients: Record<string, number[]>;
  loggedAt: string;
}

export interface PriceOverride { cents: number; date: string; source: 'manual' | 'receipt' }

export interface AppData {
  schemaVersion: number;
  createdOn: string;
  onboarded: boolean;
  demo: boolean;
  settings: Settings;
  members: Member[];
  customRecipes: Recipe[];
  customPackages: Package[];
  prices: Record<string, PriceOverride>;
  days: Record<string, DayPlan>;
  purchases: Purchase[];
  lots: Lot[];
  events: InventoryEvent[];
  foodLogs: FoodLog[];
  /** Shopping list items ticked off in the store, by week start. */
  ticked: Record<string, string[]>;
  /** Weeks where the Costco trip was switched on or off by hand. */
  costcoWeeks: Record<string, boolean>;
  /** Foods the household chose to buy in the smaller package, by week start. */
  smallPacks: Record<string, string[]>;
}
