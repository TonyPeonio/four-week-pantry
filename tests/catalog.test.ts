import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FROZEN_VERSION, INGREDIENTS, PACKAGES } from '../src/data/ingredients.ts';
import { RECIPES } from '../src/data/recipes.ts';
import { buildCatalog, recipeAllowed, recipeItems, recipeKcal, shoppablePacks } from '../src/domain/catalog.ts';
import { emptyData } from '../src/domain/defaults.ts';
import { FOODS, N, NUTRIENTS } from '../src/domain/nutrition.ts';
import { homeLife } from '../src/domain/stock.ts';
import { SLOTS } from '../src/domain/types.ts';
import { TODAY } from './helpers.ts';

const byId = new Map(INGREDIENTS.map((i) => [i.id, i]));

describe('food data', () => {
  it('has unique ids', () => {
    for (const list of [INGREDIENTS, PACKAGES, RECIPES]) expect(new Set(list.map((x) => x.id)).size).toBe(list.length);
  });

  it('has complete USDA nutrition for every ingredient', () => {
    for (const i of INGREDIENTS) {
      expect(FOODS[i.id], i.id).toBeDefined();
      expect(FOODS[i.id]!.per100g).toHaveLength(NUTRIENTS.length);
      expect(FOODS[i.id]!.per100g.every((v) => Number.isFinite(v) && v >= 0), i.id).toBe(true);
    }
  });

  it('has calories that agree with protein, carbohydrate and fat', () => {
    for (const i of INGREDIENTS) {
      const v = FOODS[i.id]!.per100g;
      const estimate = 4 * v[N.protein]! + 4 * v[N.carbs]! + 9 * v[N.fat]!;
      // High-fiber foods, spices and cocoa have fewer usable calories than the simple sum.
      if (v[N.kcal]! > 60 && v[N.fiber]! < 9) expect(Math.abs(estimate - v[N.kcal]!) / v[N.kcal]!, i.id).toBeLessThan(0.2);
    }
  });

  it('keeps every food at least a week, so one weekly trip can always cover the week', () => {
    for (const i of INGREDIENTS) {
      expect(homeLife(i), i.id).toBeGreaterThanOrEqual(7);
      expect(i.edible).toBeGreaterThan(0.4);
      expect(i.edible).toBeLessThanOrEqual(1);
      expect(i.litresPerKg).toBeGreaterThan(0);
    }
  });

  it('never stores raw meat or poultry in the fridge for longer than USDA guidance', () => {
    for (const i of INGREDIENTS.filter((x) => x.category === 'meat')) {
      const limit = i.id.startsWith('ground') || i.id.startsWith('chicken') ? 2 : 5;
      expect(i.life.fridge, i.id).toBeLessThanOrEqual(limit);
      expect(i.home).toBe('freezer');
    }
  });

  it('can buy every ingredient at one of the two stores', () => {
    for (const i of INGREDIENTS) {
      const packs = PACKAGES.filter((p) => p.ingredientId === i.id);
      expect(packs.some((p) => p.store === 'walmart' && !p.premium), i.id).toBe(true);
      for (const p of packs) {
        expect(p.grams).toBeGreaterThan(0);
        expect(Number.isInteger(p.cents) && p.cents > 0).toBe(true);
      }
    }
  });

  it('covers all the foods the household wants checked for bulk savings', () => {
    const priority = INGREDIENTS.filter((i) => i.bulkPriority).map((i) => i.id);
    for (const id of ['chicken_breast', 'ground_beef', 'salmon', 'shrimp', 'eggs', 'white_rice', 'oats', 'potatoes', 'pasta', 'fz_blueberries', 'fz_broccoli', 'greek_yogurt', 'cottage_cheese']) {
      expect(priority).toContain(id);
    }
  });
});

describe('recipes', () => {
  it('use only known ingredients in sensible amounts', () => {
    for (const r of RECIPES) {
      expect(r.slots.length, r.id).toBeGreaterThan(0);
      expect(r.steps.length, r.id).toBeGreaterThan(0);
      expect(r.total).toBeGreaterThanOrEqual(r.active);
      for (const item of r.items) {
        expect(byId.has(item.id), `${r.id}: ${item.id}`).toBe(true);
        expect(item.grams).toBeGreaterThan(0);
      }
      expect(new Set(r.items.map((i) => i.id)).size, r.id).toBe(r.items.length);
      const kcal = recipeKcal(r);
      const main = !r.slots.includes('snack') && !r.slots.includes('breakfast');
      expect(kcal, r.id).toBeGreaterThan(main ? 400 : 120);
      expect(kcal, r.id).toBeLessThan(main ? 900 : 700);
    }
  });

  it('state a safe temperature whenever raw meat, poultry or fish is cooked', () => {
    const raw: Record<string, RegExp> = {
      chicken_breast: /165°F/, chicken_thigh: /165°F/, ground_turkey: /165°F/, ground_beef: /160°F/, pork_loin: /145°F/, pork_shoulder: /195°F/,
      salmon: /145°F/, tilapia: /145°F/, shrimp: /pink and firm/,
    };
    for (const r of RECIPES) {
      for (const item of r.items) if (raw[item.id]) expect(r.steps.join(' '), `${r.id} (${item.id})`).toMatch(raw[item.id]!);
    }
  });

  it('offer enough choice for every meal', () => {
    for (const slot of SLOTS) expect(RECIPES.filter((r) => r.slots.includes(slot)).length).toBeGreaterThanOrEqual(12);
  });
});

describe('household choices', () => {
  it('hides recipes with avoided foods, even inside other products', () => {
    const data = emptyData(TODAY);
    data.settings.avoid = ['soy', 'pork'];
    const catalog = buildCatalog(data);
    for (const r of catalog.recipes.values()) {
      if (!recipeAllowed(catalog, r)) continue;
      const ids = recipeItems(r, data.settings).map((i) => i.id);
      for (const banned of ['soy_sauce', 'tofu', 'edamame', 'dark_chocolate', 'pork_loin', 'pork_shoulder']) expect(ids, r.id).not.toContain(banned);
    }
  });

  it('swaps in fortified soy milk when dairy is avoided', () => {
    const data = emptyData(TODAY);
    data.settings.avoid = ['dairy'];
    const catalog = buildCatalog(data);
    const oatmeal = catalog.recipes.get('pb-banana-oatmeal')!;
    expect(recipeAllowed(catalog, oatmeal)).toBe(true);
    expect(recipeItems(oatmeal, data.settings).map((i) => i.id)).toContain('soy_milk');
    expect(recipeAllowed(catalog, catalog.recipes.get('strawberry-crunch')!)).toBe(false);
  });

  it('offers premium packages only in premium mode', () => {
    const data = emptyData(TODAY);
    for (const mode of ['economy', 'balanced', 'pantry'] as const) {
      data.settings.mode = mode;
      const catalog = buildCatalog(data);
      for (const i of INGREDIENTS) expect(shoppablePacks(catalog, i.id).some((p) => p.premium), i.id).toBe(false);
    }
    data.settings.mode = 'premium';
    expect(shoppablePacks(buildCatalog(data), 'chicken_breast').some((p) => p.premium)).toBe(true);
  });

  it('pairs each fresh food with a frozen one of the same kind', () => {
    for (const [fresh, frozen] of Object.entries(FROZEN_VERSION)) {
      expect(byId.has(fresh) && byId.has(frozen)).toBe(true);
      expect(byId.get(frozen)!.home).toBe('freezer');
    }
  });
});

describe('old budget', () => {
  it('leaves no trace of the former $150 weekly budget', () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (/\.(ts|tsx|css|html)$/.test(name)) files.push(path);
      }
    };
    walk('src');
    expect(files.length).toBeGreaterThan(10);
    for (const file of files) expect(readFileSync(file, 'utf8'), file).not.toMatch(/\$150\b|\b15000\b|\b15_000\b/);
  });
});
