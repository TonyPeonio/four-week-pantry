// Rebuilds src/data/nutrients.generated.json from USDA FoodData Central (SR Legacy, public domain).
//   node scripts/fetch-nutrition.mjs             uses FDC_API_KEY, or USDA's shared DEMO_KEY
//   node scripts/fetch-nutrition.mjs a.json ...  reads saved API responses instead of the network
import { readFileSync, writeFileSync } from 'node:fs';

/** ingredient id -> USDA NDB number */
const NDB = {
  chicken_breast: 5062, chicken_thigh: 5096, ground_beef: 23562, ground_turkey: 5665, pork_loin: 10044,
  pork_shoulder: 10072, beef_chuck: 23093, salmon: 15236, tilapia: 15261, shrimp: 15149, tuna_can: 15121,
  salmon_can: 15260, eggs: 1123, milk: 1079, soy_milk: 16222, greek_yogurt: 1256, cottage_cheese: 1015,
  cheddar: 1009, mozzarella: 1028, parmesan: 1032, feta: 1019, butter: 1001, tofu: 16126, white_rice: 20044,
  brown_rice: 20036, oats: 8120, pasta: 20120, ww_pasta: 20124, quinoa: 20035, ww_bread: 18075,
  ww_tortilla: 28295, corn_tortilla: 18363, bran_flakes: 8029, ww_flour: 20080, popcorn: 19034,
  black_beans: 16018, kidney_beans: 16034, chickpeas: 16359, lentils: 16069, peanut_butter: 16098,
  hummus: 16158, edamame: 11212, almonds: 12061, walnuts: 12155, chia: 12006, bananas: 9040, apples: 9003,
  oranges: 9200, grapes: 9132, blueberries: 9050, avocado: 9037, spinach: 11457, romaine: 11251,
  broccoli: 11090, carrots: 11124, cabbage: 11109, onions: 11282, garlic: 11215, potatoes: 11353,
  sweet_potatoes: 11507, bell_peppers: 11821, tomatoes: 11529, cucumbers: 11205, mushrooms: 11260,
  lemon_juice: 9152, cilantro: 11165, fz_broccoli: 11092, fz_spinach: 11463, fz_peas: 11312, fz_corn: 11178,
  fz_mixed_veg: 11583, fz_green_beans: 11060, fz_blueberries: 9054, fz_strawberries: 9318, fz_mango: 9176,
  crushed_tomatoes: 11693, diced_tomatoes: 11531, tomato_paste: 11546, marinara: 6931, salsa: 6164,
  broth: 6970, olive_oil: 4053, canola_oil: 4582, soy_sauce: 16424, honey: 19296, mayo: 4025,
  chili_powder: 2009, cumin: 2014, curry_powder: 2015, oregano: 2027, garlic_powder: 2020, cinnamon: 2010,
  salt: 2047, dark_chocolate: 19904, raisins: 9298, baking_powder: 18369,
};

/** nutrient key -> FoodData Central nutrient id; the array order is the order stored in the file */
const NUTRIENTS = [
  ['kcal', 1008], ['protein', 1003], ['carbs', 1005], ['fat', 1004], ['satFat', 1258], ['fiber', 1079],
  ['sodium', 1093], ['calcium', 1087], ['iron', 1089], ['potassium', 1092], ['magnesium', 1090], ['zinc', 1095],
  ['vitA', 1106], ['vitC', 1162], ['vitD', 1114], ['folate', 1190], ['b12', 1178],
];

async function load() {
  const files = process.argv.slice(2);
  if (files.length) return files.flatMap((f) => JSON.parse(readFileSync(f, 'utf8')).foods);
  const res = await fetch(`https://api.nal.usda.gov/fdc/v1/foods/search?api_key=${process.env.FDC_API_KEY ?? 'DEMO_KEY'}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      query: Object.values(NDB).map((n) => `ndbNumber:${n}`).join(' '),
      dataType: ['SR Legacy'],
      pageSize: 200,
    }),
  });
  if (!res.ok) throw new Error(`USDA API answered ${res.status}`);
  return (await res.json()).foods;
}

const byNdb = new Map((await load()).map((f) => [Number(f.ndbNumber), f]));
const foods = {};
for (const [id, ndb] of Object.entries(NDB)) {
  const food = byNdb.get(ndb);
  if (!food) throw new Error(`USDA record ${ndb} (${id}) was not returned`);
  const values = new Map(food.foodNutrients.map((n) => [n.nutrientId, n.value]));
  const missing = NUTRIENTS.filter(([, nid]) => values.get(nid) === undefined).map(([key]) => key);
  foods[id] = {
    fdcId: food.fdcId,
    source: food.description.replace(/ \(Includes foods for USDA's Food Distribution Program\)/, ''),
    per100g: NUTRIENTS.map(([, nid]) => values.get(nid) ?? 0),
    // Not reported by USDA for this food. Counted as zero, so totals can only be understated.
    ...(missing.length ? { notReported: missing } : {}),
  };
}
const json = { nutrients: NUTRIENTS.map(([key]) => key), foods };
writeFileSync(
  new URL('../src/data/nutrients.generated.json', import.meta.url),
  `{\n"nutrients": ${JSON.stringify(json.nutrients)},\n"foods": {\n${Object.entries(foods).map(([id, f]) => `${JSON.stringify(id)}: ${JSON.stringify(f)}`).join(',\n')}\n}\n}\n`,
);
console.log(`Wrote ${Object.keys(foods).length} foods.`);
