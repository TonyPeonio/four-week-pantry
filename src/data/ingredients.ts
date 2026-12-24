import type { Avoid, Category, Ingredient, Location, Package, StoreId } from '../domain/types.ts';

/**
 * Prices are estimates for December 2026. Neither Costco nor Walmart publishes a price feed, so the site starts
 * from these and replaces them with what the household actually pays. `checked` ones were compared with published
 * 2026 store checks (see docs/DATA.md).
 *
 * Storage times follow USDA FoodKeeper guidance; frozen times are for good quality.
 */
export const PRICES_AS_OF = '2026-12-24';

const lb = (n: number) => Math.round(n * 453.592);
const oz = (n: number) => Math.round(n * 28.3495);

type PackSpec = [store: 'C' | 'W', label: string, grams: number, dollars: number, flags?: string];
interface Spec {
  edible?: number;
  home?: Location;
  life: Partial<Record<Location, number>>;
  litres?: number;
  fresh?: boolean;
  bulk?: boolean;
  contains?: Avoid[];
  piece?: [number, string, string];
  packs: PackSpec[];
}

const LITRES: Record<Category, number> = {
  meat: 1.1, seafood: 1.4, eggs: 2, dairy: 1.1, grains: 1.6, legumes: 1.2, nuts: 1.8, produce: 2, frozenVeg: 2,
  frozenFruit: 1.7, pantry: 1.1, other: 1.2, nonfood: 0,
};

const ingredients: Ingredient[] = [];
const packages: Package[] = [];
const storeId: Record<'C' | 'W', StoreId> = { C: 'costco', W: 'walmart' };

/** Flags on a package: b = bulk size, p = premium, k = price checked. */
function add(category: Category, id: string, name: string, spec: Spec) {
  ingredients.push({
    id, name, category,
    home: spec.home ?? 'pantry',
    edible: spec.edible ?? 1,
    life: spec.life,
    litresPerKg: spec.litres ?? LITRES[category],
    ...(spec.fresh ? { fresh: true } : {}),
    ...(spec.bulk ? { bulkPriority: true } : {}),
    ...(spec.contains ? { contains: spec.contains } : {}),
    ...(spec.piece ? { piece: { grams: spec.piece[0], one: spec.piece[1], many: spec.piece[2] } } : {}),
  });
  spec.packs.forEach(([store, label, grams, dollars, flags = ''], i) => {
    packages.push({
      id: `${id}-${store.toLowerCase()}${i}`,
      ingredientId: id,
      store: storeId[store],
      label,
      grams,
      cents: Math.round(dollars * 100),
      ...(flags.includes('b') ? { bulk: true } : {}),
      ...(flags.includes('p') ? { premium: true } : {}),
      ...(flags.includes('k') ? { checked: true } : {}),
    });
  });
}

// ---- Meat and poultry: portioned and frozen at home -------------------------------------------------------------
add('meat', 'chicken_breast', 'Chicken breast, boneless', {
  home: 'freezer', life: { fridge: 2, freezer: 270 }, bulk: true, contains: ['poultry'],
  packs: [
    ['W', 'Tray, about 1.2 lb', lb(1.2), 4.73], ['W', 'Family pack, about 3 lb', lb(3), 9.87, 'k'],
    ['C', 'Kirkland bulk pack, about 6.5 lb', lb(6.5), 18.85, 'bk'], ['C', 'Organic, about 5 lb', lb(5), 32.45, 'p'],
  ],
});
add('meat', 'chicken_thigh', 'Chicken thighs, boneless', {
  home: 'freezer', life: { fridge: 2, freezer: 270 }, bulk: true, contains: ['poultry'],
  packs: [
    ['W', 'Tray, about 1.2 lb', lb(1.2), 4.42], ['W', 'Family pack, about 2.5 lb', lb(2.5), 7.95],
    ['C', 'Kirkland bulk pack, about 6 lb', lb(6), 16.14, 'b'],
  ],
});
add('meat', 'ground_beef', 'Lean ground beef (about 90%)', {
  home: 'freezer', life: { fridge: 2, freezer: 120 }, bulk: true, contains: ['beef'],
  packs: [
    ['W', '1 lb pack', lb(1), 7.47], ['W', 'Tray, 2.25 lb', lb(2.25), 16.2],
    ['C', 'Kirkland lean, about 5.5 lb', lb(5.5), 36.85, 'bk'], ['C', 'Organic grass-fed, 4 lb', lb(4), 31.99, 'p'],
  ],
});
add('meat', 'ground_turkey', 'Lean ground turkey (93%)', {
  home: 'freezer', life: { fridge: 2, freezer: 120 }, bulk: true, contains: ['poultry'],
  packs: [['W', '1 lb pack', lb(1), 4.62], ['W', 'Roll, 3 lb', lb(3), 11.97], ['C', 'Kirkland, 4 packs, about 6.5 lb', lb(6.5), 24.05, 'b']],
});
add('meat', 'pork_loin', 'Pork loin, boneless', {
  home: 'freezer', life: { fridge: 4, freezer: 180 }, bulk: true, contains: ['pork'],
  packs: [['W', 'Chops, about 2 lb', lb(2), 7.74], ['C', 'Whole loin, about 7 lb', lb(7), 17.43, 'b']],
});
add('meat', 'pork_shoulder', 'Pork shoulder roast', {
  edible: 0.78, home: 'freezer', life: { fridge: 4, freezer: 180 }, bulk: true, contains: ['pork'],
  packs: [['W', 'Roast, about 4 lb', lb(4), 9.88]],
});
add('meat', 'beef_chuck', 'Beef chuck, for stew', {
  home: 'freezer', life: { fridge: 4, freezer: 240 }, bulk: true, contains: ['beef'],
  packs: [['W', 'Stew meat, about 1.5 lb', lb(1.5), 13.46], ['C', 'Chuck roast, about 5 lb', lb(5), 39.95, 'b']],
});

// ---- Seafood ----------------------------------------------------------------------------------------------------
add('seafood', 'salmon', 'Atlantic salmon, frozen', {
  home: 'freezer', life: { fridge: 2, freezer: 90 }, bulk: true, contains: ['fish'],
  packs: [['W', 'Fillets, 1 lb', lb(1), 12.48], ['C', 'Kirkland fillets, 3 lb', lb(3), 33.99, 'bk']],
});
add('seafood', 'tilapia', 'Tilapia, frozen', {
  home: 'freezer', life: { fridge: 2, freezer: 180 }, bulk: true, contains: ['fish'],
  packs: [['W', 'Fillets, 2 lb', lb(2), 9.12], ['C', 'Fillets, 4 lb', lb(4), 17.49, 'b']],
});
add('seafood', 'shrimp', 'Shrimp, raw, frozen', {
  home: 'freezer', life: { fridge: 2, freezer: 180 }, bulk: true, contains: ['shellfish'],
  packs: [['W', 'Peeled, 12 oz', oz(12), 6.97], ['C', 'Kirkland peeled, 2 lb', lb(2), 15.49, 'b']],
});
add('seafood', 'tuna_can', 'Light tuna, canned in water', {
  life: { pantry: 900 }, contains: ['fish'],
  packs: [['W', '4 cans, 16 oz drained', oz(16), 3.98]],
});
add('seafood', 'salmon_can', 'Pink salmon, canned, with bones', {
  life: { pantry: 900 }, contains: ['fish'],
  packs: [['W', '14.75 oz can, 12.5 oz drained', oz(12.5), 4.27]],
});

// ---- Eggs and dairy -----------------------------------------------------------------------------------------------
add('eggs', 'eggs', 'Eggs, large', {
  home: 'fridge', life: { fridge: 30 }, bulk: true, contains: ['egg'], piece: [50, 'egg', 'eggs'],
  packs: [
    ['W', '1 dozen', 600, 1.78, 'k'], ['W', '18 count', 900, 2.47, 'k'], ['W', '60 count', 3000, 7.94, 'b'],
    ['C', 'Kirkland, 5 dozen', 3000, 9.99, 'bk'], ['C', 'Pasture-raised, 2 dozen', 1200, 8.49, 'p'],
  ],
});
add('dairy', 'milk', 'Milk, 2%', {
  home: 'fridge', life: { fridge: 10 }, fresh: true, contains: ['dairy'],
  packs: [
    ['W', 'Half gallon', 1952, 2.14], ['W', '1 gallon', 3904, 3.42, 'k'], ['C', 'Kirkland, 2 gallons', 7808, 6.78, 'b'],
    ['C', 'Organic, 3 half gallons', 5856, 13.99, 'p'],
  ],
});
add('dairy', 'soy_milk', 'Soy milk, unsweetened, fortified', {
  home: 'fridge', life: { fridge: 10 }, fresh: true, contains: ['soy'],
  packs: [['W', 'Half gallon', 1952, 3.12]],
});
add('dairy', 'greek_yogurt', 'Greek yogurt, plain nonfat', {
  home: 'fridge', life: { fridge: 14 }, bulk: true, contains: ['dairy'],
  packs: [['W', '32 oz tub', oz(32), 4.12], ['C', 'Kirkland, 48 oz tub', oz(48), 6.99, 'bk']],
});
add('dairy', 'cottage_cheese', 'Cottage cheese, 2%', {
  home: 'fridge', life: { fridge: 14 }, bulk: true, contains: ['dairy'],
  packs: [['W', '24 oz tub', oz(24), 3.12], ['C', '3 lb tub', lb(3), 5.79, 'b']],
});
add('dairy', 'cheddar', 'Cheddar cheese', {
  home: 'fridge', life: { fridge: 35, freezer: 180 }, contains: ['dairy'],
  packs: [['W', '8 oz block', oz(8), 2.22], ['W', '2 lb block', lb(2), 7.97], ['C', 'Aged, 2 lb block', lb(2), 7.49, 'b']],
});
add('dairy', 'mozzarella', 'Mozzarella, part-skim, shredded', {
  home: 'fridge', life: { fridge: 28, freezer: 120 }, contains: ['dairy'],
  packs: [['W', '8 oz bag', oz(8), 2.22], ['W', '2 lb bag', lb(2), 7.48], ['C', '2 bags, 5 lb', lb(5), 17.49, 'b']],
});
add('dairy', 'parmesan', 'Parmesan, grated', {
  home: 'fridge', life: { fridge: 120 }, contains: ['dairy'],
  packs: [['W', '8 oz', oz(8), 3.44]],
});
add('dairy', 'feta', 'Feta, crumbled', {
  home: 'fridge', life: { fridge: 21 }, contains: ['dairy'],
  packs: [['W', '6 oz', oz(6), 3.12], ['C', '24 oz', oz(24), 9.99, 'b']],
});
add('dairy', 'butter', 'Butter, salted', {
  home: 'fridge', life: { fridge: 90, freezer: 270 }, contains: ['dairy'],
  packs: [['W', '1 lb', lb(1), 3.98], ['C', 'Kirkland, 4 lb', lb(4), 11.49, 'b']],
});

// ---- Grains -------------------------------------------------------------------------------------------------------
add('grains', 'white_rice', 'White rice, long-grain, enriched', {
  life: { pantry: 700 }, litres: 1.2, bulk: true,
  packs: [['W', '5 lb bag', lb(5), 3.37, 'k'], ['C', 'Kirkland jasmine, 25 lb', lb(25), 14.99, 'bk']],
});
add('grains', 'brown_rice', 'Brown rice', {
  life: { pantry: 180 }, litres: 1.2, bulk: true,
  packs: [['W', '2 lb bag', lb(2), 1.94], ['W', '5 lb bag', lb(5), 4.38], ['C', '12 lb bag', lb(12), 12.49, 'b']],
});
add('grains', 'oats', 'Rolled oats', {
  life: { pantry: 300 }, litres: 2.5, bulk: true, contains: ['gluten'],
  packs: [['W', '42 oz canister', oz(42), 4.38, 'k'], ['C', '10 lb box', lb(10), 10.99, 'b']],
});
add('grains', 'pasta', 'Pasta, enriched', {
  life: { pantry: 600 }, litres: 2, bulk: true, contains: ['gluten'],
  packs: [['W', '16 oz', oz(16), 1.24, 'k'], ['C', '6 packs, 6.6 lb', lb(6.6), 9.49, 'b']],
});
add('grains', 'ww_pasta', 'Whole-wheat pasta', {
  life: { pantry: 500 }, litres: 2, bulk: true, contains: ['gluten'],
  packs: [['W', '16 oz', oz(16), 1.42]],
});
add('grains', 'quinoa', 'Quinoa', {
  life: { pantry: 600 }, litres: 1.3,
  packs: [['W', '16 oz', oz(16), 3.24], ['C', 'Kirkland organic, 4.5 lb', lb(4.5), 10.49, 'b']],
});
add('grains', 'ww_bread', 'Whole-wheat bread', {
  home: 'freezer', life: { pantry: 7, freezer: 90 }, litres: 4, contains: ['gluten'], piece: [43, 'slice', 'slices'],
  packs: [['W', '20 oz loaf', oz(20), 1.97], ['C', 'Seeded organic, 2 loaves, 54 oz', oz(54), 9.99, 'p']],
});
add('grains', 'ww_tortilla', 'Whole-wheat tortillas', {
  home: 'fridge', life: { pantry: 10, fridge: 28, freezer: 120 }, contains: ['gluten'],
  packs: [['W', '10 count, 16 oz', oz(16), 2.72]],
});
add('grains', 'corn_tortilla', 'Corn tortillas', {
  home: 'fridge', life: { pantry: 10, fridge: 35, freezer: 120 }, piece: [26, 'tortilla', 'tortillas'],
  packs: [['W', '30 count, 27 oz', oz(27), 2.34]],
});
add('grains', 'bran_flakes', 'Bran flakes, fortified', {
  life: { pantry: 120 }, litres: 6, contains: ['gluten'],
  packs: [['W', '18 oz box', oz(18), 2.97]],
});
add('grains', 'ww_flour', 'Whole-wheat flour', {
  life: { pantry: 120 }, litres: 1.7, contains: ['gluten'],
  packs: [['W', '5 lb bag', lb(5), 3.98]],
});
add('grains', 'popcorn', 'Popcorn kernels', {
  life: { pantry: 600 }, edible: 0.82,
  packs: [['W', '2 lb bag', lb(2), 2.42]],
});

// ---- Beans, tofu and nuts ------------------------------------------------------------------------------------------
add('legumes', 'black_beans', 'Black beans, canned', {
  life: { pantry: 900 }, piece: [425, 'can', 'cans'],
  packs: [['W', '15 oz can', 425, 0.92, 'k'], ['C', 'Organic, 8 cans', 3400, 9.49, 'p']],
});
add('legumes', 'kidney_beans', 'Kidney beans, canned', {
  life: { pantry: 900 }, piece: [425, 'can', 'cans'],
  packs: [['W', '15 oz can', 425, 0.94]],
});
add('legumes', 'chickpeas', 'Chickpeas, canned', {
  life: { pantry: 900 }, edible: 0.6, piece: [425, 'can', 'cans'],
  packs: [['W', '15 oz can', 425, 0.94], ['C', 'Organic, 8 cans', 3400, 9.99, 'p']],
});
add('legumes', 'lentils', 'Lentils, dry', {
  life: { pantry: 365 },
  packs: [['W', '1 lb bag', lb(1), 1.68]],
});
add('legumes', 'tofu', 'Tofu, firm', {
  home: 'fridge', life: { fridge: 21, freezer: 120 }, contains: ['soy'],
  packs: [['W', '14 oz block', oz(14), 1.98]],
});
add('legumes', 'edamame', 'Edamame, shelled, frozen', {
  home: 'freezer', life: { freezer: 240 }, litres: 1.8, contains: ['soy'],
  packs: [['W', '12 oz bag', oz(12), 2.08]],
});
add('legumes', 'hummus', 'Hummus', {
  home: 'fridge', life: { fridge: 14 }, contains: ['sesame'],
  packs: [['W', '10 oz tub', oz(10), 2.98], ['C', '32 oz tub', oz(32), 7.49, 'b']],
});
add('nuts', 'peanut_butter', 'Peanut butter', {
  life: { pantry: 240 }, contains: ['peanut'],
  packs: [['W', '16 oz jar', oz(16), 1.94], ['W', '40 oz jar', oz(40), 4.34], ['C', 'Organic, 2 jars, 56 oz', oz(56), 11.49, 'p']],
});
add('nuts', 'almonds', 'Almonds', {
  life: { pantry: 240, freezer: 600 }, contains: ['treenut'],
  packs: [['W', '14 oz bag', oz(14), 5.92], ['C', 'Kirkland, 3 lb', lb(3), 14.49, 'b']],
});
add('nuts', 'walnuts', 'Walnuts', {
  life: { pantry: 180, freezer: 600 }, contains: ['treenut'],
  packs: [['W', '16 oz bag', oz(16), 6.24], ['C', 'Kirkland, 3 lb', lb(3), 12.99, 'b']],
});
add('nuts', 'chia', 'Chia seeds', {
  life: { pantry: 600 },
  packs: [['W', '12 oz bag', oz(12), 3.97]],
});

// ---- Fresh produce --------------------------------------------------------------------------------------------------
add('produce', 'bananas', 'Bananas', {
  edible: 0.64, life: { pantry: 7 }, fresh: true, piece: [185, 'banana', 'bananas'],
  packs: [['W', 'Bunch, about 3 lb', lb(3), 1.65, 'k'], ['C', 'Bunch, 3 lb', lb(3), 1.99]],
});
add('produce', 'apples', 'Apples', {
  edible: 0.9, home: 'fridge', life: { fridge: 35, pantry: 10 }, fresh: true, piece: [200, 'apple', 'apples'],
  packs: [['W', '3 lb bag', lb(3), 4.12], ['C', '5.5 lb tray', lb(5.5), 8.99, 'b']],
});
add('produce', 'oranges', 'Oranges', {
  edible: 0.73, home: 'fridge', life: { fridge: 24, pantry: 10 }, fresh: true, piece: [185, 'orange', 'oranges'],
  packs: [['W', '3 lb bag', lb(3), 4.24], ['C', '8 lb bag', lb(8), 10.49, 'b']],
});
add('produce', 'grapes', 'Grapes', {
  edible: 0.96, home: 'fridge', life: { fridge: 8 }, fresh: true,
  packs: [['W', 'Bag, about 2 lb', lb(2), 4.36], ['C', '3 lb box', lb(3), 7.49]],
});
add('produce', 'blueberries', 'Blueberries, fresh', {
  edible: 0.98, home: 'fridge', life: { fridge: 8 }, fresh: true,
  packs: [['W', '11 oz box', oz(11), 3.67], ['C', '18 oz box', oz(18), 6.49]],
});
add('produce', 'avocado', 'Avocados', {
  edible: 0.74, home: 'fridge', life: { fridge: 7 }, fresh: true, piece: [185, 'avocado', 'avocados'],
  packs: [['W', 'Single', 185, 0.88], ['W', 'Bag of 4', 740, 3.12], ['C', 'Bag of 6', 1110, 6.49]],
});
add('produce', 'spinach', 'Spinach, fresh', {
  edible: 0.97, home: 'fridge', life: { fridge: 7 }, litres: 6, fresh: true,
  packs: [['W', '10 oz bag', oz(10), 2.38], ['C', 'Organic, 1 lb', lb(1), 4.49]],
});
add('produce', 'romaine', 'Romaine hearts', {
  edible: 0.94, home: 'fridge', life: { fridge: 9 }, litres: 4, fresh: true,
  packs: [['W', '3 hearts, 18 oz', oz(18), 3.24], ['C', '6 hearts, 36 oz', oz(36), 4.99]],
});
add('produce', 'broccoli', 'Broccoli, fresh', {
  edible: 0.81, home: 'fridge', life: { fridge: 7 }, litres: 3, fresh: true,
  packs: [['W', 'Crowns, about 1 lb', lb(1), 1.92], ['C', 'Florets, 3 lb', lb(3), 6.49, 'b']],
});
add('produce', 'carrots', 'Carrots', {
  edible: 0.89, home: 'fridge', life: { fridge: 28 }, fresh: true,
  packs: [['W', '2 lb bag', lb(2), 1.92], ['C', 'Organic, 6 lb', lb(6), 5.99, 'b']],
});
add('produce', 'cabbage', 'Green cabbage', {
  edible: 0.8, home: 'fridge', life: { fridge: 21 }, fresh: true,
  packs: [['W', 'Head, about 2.5 lb', lb(2.5), 2.1]],
});
add('produce', 'onions', 'Yellow onions', {
  edible: 0.9, life: { pantry: 40 }, fresh: true,
  packs: [['W', '3 lb bag', lb(3), 2.84], ['C', '10 lb bag', lb(10), 7.49, 'b']],
});
add('produce', 'garlic', 'Garlic', {
  edible: 0.87, life: { pantry: 60 }, fresh: true,
  packs: [['W', '3 heads', 150, 1.48]],
});
add('produce', 'potatoes', 'Russet potatoes', {
  edible: 0.95, life: { pantry: 30 }, litres: 1.6, fresh: true, bulk: true, piece: [215, 'potato', 'potatoes'],
  packs: [['W', '5 lb bag', lb(5), 2.47, 'k'], ['W', '10 lb bag', lb(10), 4.54, 'bk'], ['C', '20 lb bag', lb(20), 9.49, 'b']],
});
add('produce', 'sweet_potatoes', 'Sweet potatoes', {
  edible: 0.92, life: { pantry: 25 }, litres: 1.6, fresh: true, bulk: true,
  packs: [['W', '3 lb bag', lb(3), 3.18], ['C', '6 lb bag', lb(6), 6.99, 'b']],
});
add('produce', 'bell_peppers', 'Bell peppers', {
  edible: 0.82, home: 'fridge', life: { fridge: 10 }, litres: 3, fresh: true, piece: [165, 'pepper', 'peppers'],
  packs: [['W', '3 count', 495, 3.68], ['C', '6 count', 990, 7.29]],
});
add('produce', 'tomatoes', 'Tomatoes', {
  edible: 0.91, home: 'fridge', life: { fridge: 8, pantry: 5 }, fresh: true,
  packs: [['W', 'Roma, about 1 lb', lb(1), 1.68], ['W', 'Roma, about 2 lb', lb(2), 3.24]],
});
add('produce', 'cucumbers', 'Cucumbers', {
  edible: 0.97, home: 'fridge', life: { fridge: 7 }, fresh: true, piece: [300, 'cucumber', 'cucumbers'],
  packs: [['W', 'Single', 300, 0.84]],
});
add('produce', 'mushrooms', 'White mushrooms', {
  edible: 0.97, home: 'fridge', life: { fridge: 7 }, litres: 4, fresh: true,
  packs: [['W', '8 oz box', oz(8), 2.18], ['C', '24 oz box', oz(24), 5.49]],
});
add('produce', 'cilantro', 'Cilantro', {
  edible: 0.8, home: 'fridge', life: { fridge: 8 }, fresh: true,
  packs: [['W', 'Bunch', 80, 0.94]],
});

// ---- Frozen produce --------------------------------------------------------------------------------------------------
add('frozenVeg', 'fz_broccoli', 'Broccoli, frozen', {
  home: 'freezer', life: { freezer: 240 }, bulk: true,
  packs: [['W', '12 oz bag', oz(12), 1.22, 'k'], ['W', '32 oz bag', oz(32), 3.12], ['C', 'Kirkland organic, 4 lb', lb(4), 8.99, 'p']],
});
add('frozenVeg', 'fz_spinach', 'Spinach, frozen', {
  home: 'freezer', life: { freezer: 240 }, bulk: true,
  packs: [['W', '12 oz bag', oz(12), 1.38], ['W', '32 oz bag', oz(32), 3.34]],
});
add('frozenVeg', 'fz_peas', 'Green peas, frozen', {
  home: 'freezer', life: { freezer: 240 }, litres: 1.7, bulk: true,
  packs: [['W', '12 oz bag', oz(12), 1.14], ['W', '32 oz bag', oz(32), 2.72], ['C', '5 lb bag', lb(5), 6.49, 'b']],
});
add('frozenVeg', 'fz_corn', 'Corn, frozen', {
  home: 'freezer', life: { freezer: 240 }, litres: 1.7, bulk: true,
  packs: [['W', '12 oz bag', oz(12), 1.08], ['W', '32 oz bag', oz(32), 2.54]],
});
add('frozenVeg', 'fz_mixed_veg', 'Mixed vegetables, frozen', {
  home: 'freezer', life: { freezer: 240 }, litres: 1.7, bulk: true,
  packs: [['W', '12 oz bag', oz(12), 1.14], ['W', '32 oz bag', oz(32), 2.72], ['C', '5.5 lb bag', lb(5.5), 6.99, 'b']],
});
add('frozenVeg', 'fz_green_beans', 'Green beans, frozen', {
  home: 'freezer', life: { freezer: 240 }, bulk: true,
  packs: [['W', '12 oz bag', oz(12), 1.18], ['W', '32 oz bag', oz(32), 2.78]],
});
add('frozenFruit', 'fz_blueberries', 'Blueberries, frozen', {
  home: 'freezer', life: { freezer: 240 }, bulk: true,
  packs: [['W', '16 oz bag', oz(16), 3.44], ['W', '48 oz bag', oz(48), 9.24], ['C', 'Kirkland, 5 lb', lb(5), 13.49, 'b']],
});
add('frozenFruit', 'fz_strawberries', 'Strawberries, frozen', {
  home: 'freezer', life: { freezer: 240 }, bulk: true,
  packs: [['W', '16 oz bag', oz(16), 2.68], ['W', '64 oz bag', oz(64), 9.12], ['C', 'Kirkland, 6 lb', lb(6), 12.49, 'b']],
});
add('frozenFruit', 'fz_mango', 'Mango chunks, frozen', {
  home: 'freezer', life: { freezer: 240 }, bulk: true,
  packs: [['W', '16 oz bag', oz(16), 2.94], ['W', '48 oz bag', oz(48), 8.34], ['C', '6 lb bag', lb(6), 13.49, 'b']],
});

// ---- Pantry ------------------------------------------------------------------------------------------------------------
add('pantry', 'crushed_tomatoes', 'Crushed tomatoes, canned', {
  life: { pantry: 540 }, piece: [794, 'can', 'cans'],
  packs: [['W', '28 oz can', 794, 1.38]],
});
add('pantry', 'diced_tomatoes', 'Diced tomatoes, canned', {
  life: { pantry: 540 }, piece: [411, 'can', 'cans'],
  packs: [['W', '14.5 oz can', 411, 0.96], ['C', 'Organic, 8 cans', 3288, 8.99, 'p']],
});
add('pantry', 'tomato_paste', 'Tomato paste', {
  life: { pantry: 540 }, piece: [170, 'can', 'cans'],
  packs: [['W', '6 oz can', 170, 0.86]],
});
add('pantry', 'marinara', 'Marinara sauce', {
  life: { pantry: 540 },
  packs: [['W', '24 oz jar', oz(24), 1.97], ['C', "Rao's, 2 jars, 56 oz", oz(56), 12.99, 'p']],
});
add('pantry', 'salsa', 'Salsa', { life: { pantry: 540 }, packs: [['W', '24 oz jar', oz(24), 2.47]] });
add('pantry', 'broth', 'Chicken broth, low sodium', {
  life: { pantry: 365 }, contains: ['poultry'],
  packs: [['W', '32 oz carton', oz(32), 1.48]],
});
add('pantry', 'olive_oil', 'Olive oil', {
  life: { pantry: 540 },
  packs: [['W', '25.5 fl oz bottle', 690, 7.92], ['C', 'Kirkland extra virgin, 2 L', 1830, 19.99, 'bk']],
});
add('pantry', 'canola_oil', 'Canola oil', { life: { pantry: 540 }, packs: [['W', '48 fl oz bottle', 1306, 3.97]] });
add('pantry', 'soy_sauce', 'Soy sauce, low sodium', {
  life: { pantry: 700 }, contains: ['soy', 'gluten'],
  packs: [['W', '15 fl oz bottle', 510, 2.12]],
});
add('pantry', 'honey', 'Honey', {
  life: { pantry: 700 },
  packs: [['W', '12 oz bottle', oz(12), 3.62], ['C', '3 bottles, 72 oz', oz(72), 16.99, 'b']],
});
add('pantry', 'mayo', 'Mayonnaise', {
  home: 'fridge', life: { fridge: 90 }, contains: ['egg'],
  packs: [['W', '30 fl oz jar', 850, 3.48]],
});
add('pantry', 'lemon_juice', 'Lemon juice, bottled', {
  home: 'fridge', life: { fridge: 240 },
  packs: [['W', '15 fl oz bottle', 450, 1.78]],
});
add('pantry', 'raisins', 'Raisins', { life: { pantry: 300 }, packs: [['W', '20 oz canister', oz(20), 4.12]] });
add('pantry', 'dark_chocolate', 'Dark chocolate, 70% or more', {
  life: { pantry: 500 }, contains: ['dairy', 'soy'],
  packs: [['W', '3.5 oz bar', oz(3.5), 2.22]],
});
add('pantry', 'chili_powder', 'Chili powder', { life: { pantry: 900 }, packs: [['W', '3 oz jar', oz(3), 1.24]] });
add('pantry', 'cumin', 'Ground cumin', { life: { pantry: 900 }, packs: [['W', '2.5 oz jar', oz(2.5), 1.48]] });
add('pantry', 'curry_powder', 'Curry powder', { life: { pantry: 900 }, packs: [['W', '2 oz jar', oz(2), 1.48]] });
add('pantry', 'oregano', 'Dried oregano', { life: { pantry: 900 }, packs: [['W', '0.9 oz jar', oz(0.9), 1.24]] });
add('pantry', 'garlic_powder', 'Garlic powder', { life: { pantry: 900 }, packs: [['W', '3.4 oz jar', oz(3.4), 1.24]] });
add('pantry', 'cinnamon', 'Ground cinnamon', { life: { pantry: 900 }, packs: [['W', '2.5 oz jar', oz(2.5), 1.24]] });
add('pantry', 'salt', 'Salt', { life: { pantry: 3000 }, packs: [['W', '26 oz canister', oz(26), 0.77]] });
add('pantry', 'baking_powder', 'Baking powder', { life: { pantry: 300 }, packs: [['W', '8.1 oz can', oz(8.1), 1.98]] });

export const INGREDIENTS: readonly Ingredient[] = ingredients;
export const PACKAGES: readonly Package[] = packages;

/** Foods sold by volume, with grams per millilitre. */
export const LIQUID: Readonly<Record<string, number>> = { milk: 1.03, soy_milk: 1.03, broth: 1, olive_oil: 0.916, canola_oil: 0.92, soy_sauce: 1.15, lemon_juice: 1.02 };

/** Fresh produce and a frozen version with comparable nutrition. */
export const FROZEN_VERSION: Readonly<Record<string, string>> = {
  broccoli: 'fz_broccoli',
  spinach: 'fz_spinach',
  blueberries: 'fz_blueberries',
};
/** Swapped in automatically when a household avoids dairy. */
export const DAIRY_FREE_VERSION: Readonly<Record<string, string>> = { milk: 'soy_milk' };
