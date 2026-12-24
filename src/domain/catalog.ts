import { DAIRY_FREE_VERSION, INGREDIENTS, PACKAGES } from '../data/ingredients.ts';
import { RECIPES } from '../data/recipes.ts';
import { N, nutrientsOf } from './nutrition.ts';
import type { AppData, Avoid, Ingredient, Package, PriceOverride, Recipe, Settings, StoreId } from './types.ts';

export interface PricedPackage extends Package {
  centsPerGram: number;
  /** The price this site started with, before the household's own prices. */
  startingCents: number;
  override?: PriceOverride;
}

export interface Catalog {
  ingredients: Map<string, Ingredient>;
  packages: Map<string, PricedPackage>;
  packsOf: Map<string, PricedPackage[]>;
  recipes: Map<string, Recipe>;
  settings: Settings;
}

type CatalogInput = Pick<AppData, 'settings' | 'customRecipes' | 'customPackages' | 'prices'>;

export function buildCatalog(data: CatalogInput): Catalog {
  const ingredients = new Map(INGREDIENTS.map((i) => [i.id, i]));
  const packages = new Map<string, PricedPackage>();
  const packsOf = new Map<string, PricedPackage[]>();
  for (const pack of [...PACKAGES, ...data.customPackages]) {
    if (!ingredients.has(pack.ingredientId)) continue;
    const override = data.prices[pack.id];
    const cents = override?.cents ?? pack.cents;
    const priced: PricedPackage = {
      ...pack, cents, startingCents: pack.cents, centsPerGram: cents / pack.grams, ...(override ? { override } : {}),
    };
    packages.set(pack.id, priced);
    const list = packsOf.get(pack.ingredientId);
    if (list) list.push(priced);
    else packsOf.set(pack.ingredientId, [priced]);
  }
  const recipes = new Map([...RECIPES, ...data.customRecipes].map((r) => [r.id, r]));
  return { ingredients, packages, packsOf, recipes, settings: data.settings };
}

const enabled = (settings: Settings, store: StoreId) => store === 'other' || settings.stores[store];

/** Packages this household would consider: its stores, and premium versions only in Premium mode. */
export function shoppablePacks(catalog: Catalog, ingredientId: string): PricedPackage[] {
  const all = catalog.packsOf.get(ingredientId) ?? [];
  const inStores = all.filter((p) => enabled(catalog.settings, p.store));
  const pool = inStores.length ? inStores : all;
  if (catalog.settings.mode === 'premium') return pool;
  const regular = pool.filter((p) => !p.premium);
  return regular.length ? regular : pool;
}

/** What a gram normally costs without buying in bulk. Used to value food whose price was never recorded. */
export function usualCentsPerGram(catalog: Catalog, ingredientId: string): number {
  const packs = shoppablePacks(catalog, ingredientId);
  const plain = packs.filter((p) => !p.bulk && !p.premium);
  const pool = plain.length ? plain : packs;
  return pool.length ? Math.min(...pool.map((p) => p.centsPerGram)) : 0;
}

export interface Item { id: string; grams: number }

/** The ingredients of one serving after dairy-free swaps and any swaps made on this meal. */
export function recipeItems(recipe: Recipe, settings: Settings, subs?: Record<string, string>): Item[] {
  const dairyFree = settings.avoid.includes('dairy');
  if (!subs && !dairyFree) return recipe.items;
  return recipe.items.map((item) => {
    let id = subs?.[item.id] ?? item.id;
    if (dairyFree) id = DAIRY_FREE_VERSION[id] ?? id;
    return id === item.id ? item : { id, grams: item.grams };
  });
}

const nutrientCache = new WeakMap<Item[], Map<boolean, number[]>>();

/** Nutrients in one standard serving. */
export function recipeNutrients(recipe: Recipe, items: Item[] = recipe.items): number[] {
  let byCooked = nutrientCache.get(items);
  if (!byCooked) nutrientCache.set(items, (byCooked = new Map()));
  let value = byCooked.get(recipe.cooked);
  if (!value) byCooked.set(recipe.cooked, (value = nutrientsOf(items, recipe.cooked)));
  return value;
}

export const recipeKcal = (recipe: Recipe, items?: Item[]) => recipeNutrients(recipe, items)[N.kcal]!;

export function avoidedIn(ingredient: Ingredient | undefined, avoid: readonly Avoid[]): Avoid | undefined {
  return ingredient?.contains?.find((c) => avoid.includes(c));
}

/** Whether the household's allergies, dislikes and hidden recipes allow this recipe. */
export function recipeAllowed(catalog: Catalog, recipe: Recipe): boolean {
  const { avoid, excludedIngredients, excludedRecipes } = catalog.settings;
  if (excludedRecipes.includes(recipe.id)) return false;
  return recipeItems(recipe, catalog.settings).every((item) => {
    const ingredient = catalog.ingredients.get(item.id);
    return ingredient !== undefined && !avoidedIn(ingredient, avoid) && !excludedIngredients.includes(item.id);
  });
}

/** The food that gives a recipe its identity, used for variety. */
export function mainProtein(recipe: Recipe, catalog: Catalog): string | null {
  let best: { id: string; grams: number } | null = null;
  for (const item of recipe.items) {
    const category = catalog.ingredients.get(item.id)?.category;
    if (category !== 'meat' && category !== 'seafood' && category !== 'legumes' && category !== 'eggs') continue;
    const weight = item.grams * (category === 'meat' || category === 'seafood' ? 2 : 1);
    if (!best || weight > best.grams) best = { id: item.id, grams: weight };
  }
  return best?.id ?? null;
}

const FAMILY: Record<string, string> = {
  chicken_breast: 'chicken', chicken_thigh: 'chicken', ground_beef: 'beef', beef_chuck: 'beef', ground_turkey: 'turkey',
  pork_loin: 'pork', pork_shoulder: 'pork', salmon: 'salmon', salmon_can: 'salmon', tuna_can: 'tuna',
  black_beans: 'beans', kidney_beans: 'beans', chickpeas: 'beans', lentils: 'lentils',
};
export const proteinFamily = (id: string | null) => (id ? (FAMILY[id] ?? id) : 'none');
