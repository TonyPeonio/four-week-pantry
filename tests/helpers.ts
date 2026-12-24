import { buildCatalog } from '../src/domain/catalog.ts';
import { applyPlan, confirmPurchase, type Draft } from '../src/domain/commands.ts';
import { emptyData } from '../src/domain/defaults.ts';
import { generatePlan } from '../src/domain/planner.ts';
import type { AppData, Mode, PurchaseLine, StoreId } from '../src/domain/types.ts';

export const TODAY = '2026-12-24';
export const NOW = '2026-12-24T12:00:00.000Z';

export function planned(options: { mode?: Mode; seed?: number; days?: number; effort?: number; start?: string; change?: (d: AppData) => void } = {}): AppData {
  const data = emptyData(TODAY);
  data.settings.mode = options.mode ?? 'balanced';
  options.change?.(data);
  const request = { start: options.start ?? TODAY, days: options.days ?? 28, seed: options.seed ?? 1, effort: options.effort ?? 1 };
  return applyPlan(data, generatePlan(data, buildCatalog(data), TODAY, request), request, TODAY);
}

let count = 0;
export function line(patch: Partial<PurchaseLine> = {}): PurchaseLine {
  count++;
  return {
    id: `line-${count}`, description: 'White rice', ingredientId: 'white_rice', packageId: 'white_rice-w0', quantity: 1, grams: 2268, cents: 337,
    category: 'grains', location: 'pantry', ...patch,
  };
}

/** A grocery line with no pantry tracking, for tests about money alone. */
export const spend = (cents: number, description = 'Groceries') =>
  line({ description, ingredientId: null, packageId: null, grams: 0, cents, category: 'other' });

export function draft(patch: Partial<Draft> = {}): Draft {
  count++;
  return {
    id: `buy-${count}`, date: TODAY, store: 'walmart' as StoreId, lines: [line()], taxCents: 0, discountCents: 0, source: 'manual',
    receiptNumber: '', photoHash: '', ...patch,
  };
}

export function buy(data: AppData, patch: Partial<Draft>): AppData {
  const result = confirmPurchase(data, buildCatalog(data), draft(patch), TODAY, NOW);
  if (!result.ok) throw new Error(`Purchase refused: ${JSON.stringify(result)}`);
  return result.data;
}
