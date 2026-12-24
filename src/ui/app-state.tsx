import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { budgetView, type BudgetView } from '../domain/budget.ts';
import { buildCatalog, recipeAllowed, type Catalog } from '../domain/catalog.ts';
import { applyPlan, newId, setMeal, type Draft } from '../domain/commands.ts';
import { addDays, daysBetween, weekOf } from '../domain/dates.ts';
import { findSavings, type SavingIdea } from '../domain/savings.ts';
import { loggedMeals, mealKey, project, type Projection } from '../domain/shopping.ts';
import { SLOTS, type AppData, type DayPlan, type Slot } from '../domain/types.ts';
import { store } from '../storage/store.ts';
import { runJob } from '../worker/client.ts';
import { SLOT_NAME } from './format.ts';

/** Everything a page needs, worked out once from the saved data. */
export interface App {
  data: AppData;
  today: string;
  thisWeek: string;
  catalog: Catalog;
  projection: Projection;
  budget: BudgetView;
  planning: { busy: boolean; note: string | null; failed: boolean };
  /** Fills every open meal in a run of days. */
  plan: (start: string, days: number) => Promise<void>;
  /** Planned meals that no longer fit the household's food choices. */
  ruledOut: RuledOutMeal[];
  replaceRuledOut: () => Promise<void>;
  /** The purchase being entered or corrected, if any. */
  entry: PurchaseEntry | null;
  openEntry: (entry: PurchaseEntry | null) => void;
}

interface RuledOutMeal { date: string; slot: Slot; name: string }

function findRuledOut(data: AppData, catalog: Catalog, today: string): RuledOutMeal[] {
  const logged = loggedMeals(data);
  const found: RuledOutMeal[] = [];
  for (const [date, day] of Object.entries(data.days)) {
    if (date < today) continue;
    for (const slot of SLOTS) {
      const meal = day[slot];
      const recipe = meal?.recipeId && meal.status === 'planned' ? catalog.recipes.get(meal.recipeId) : undefined;
      if (recipe && !logged.has(mealKey(date, slot)) && !recipeAllowed(catalog, recipe)) found.push({ date, slot, name: recipe.name });
    }
  }
  return found;
}

export interface PurchaseEntry {
  draft: Draft;
  /** Set when correcting a saved purchase. */
  replacing?: string;
  /** Total printed on the receipt, to compare with the lines. */
  printedTotalCents?: number | null;
  title: string;
}

const AppContext = createContext<App | null>(null);

export function useApp(): App {
  const app = useContext(AppContext);
  if (!app) throw new Error('useApp must be used inside AppProvider');
  return app;
}

export const useStore = () => useSyncExternalStore(store.subscribe, store.get);

export function AppProvider({ children }: { children: ReactNode }) {
  const { data, today } = useStore();
  const { settings, members, days, lots, foodLogs, purchases, costcoWeeks, smallPacks, customRecipes, customPackages, prices } = data;
  const catalog = useMemo(() => buildCatalog({ settings, customRecipes, customPackages, prices }), [settings, customRecipes, customPackages, prices]);
  const projection = useMemo(
    () => project({ settings, members, days, lots, foodLogs, purchases, costcoWeeks, smallPacks }, catalog, today),
    [settings, members, days, lots, foodLogs, purchases, costcoWeeks, smallPacks, catalog, today],
  );
  const budget = useMemo(() => budgetView(data, projection, today), [data, projection, today]);

  const [planning, setPlanning] = useState<App['planning']>({ busy: false, note: null, failed: false });
  const busy = useRef(false);
  const plan = useCallback(async (start: string, count: number) => {
    if (busy.current) return;
    busy.current = true;
    setPlanning({ busy: true, note: null, failed: false });
    try {
      const { data: now, today: day } = store.get();
      const request = { start, days: count, seed: crypto.getRandomValues(new Uint32Array(1))[0]! };
      const result = await runJob({ type: 'plan', data: now, today: day, request });
      store.update((d) => applyPlan(d, result, request, day), count > 7 ? 'New four-week plan' : 'New plan for the week');
      const thin = result.thinSlots.map((s: Slot) => SLOT_NAME[s].toLowerCase());
      setPlanning({
        busy: false, failed: false,
        note: thin.length
          ? `Few recipes fit your choices for ${thin.join(' and ')}, so expect repeats and check the nutrition summary. Adding your own recipes or allowing more foods will help.`
          : null,
      });
    } catch {
      setPlanning({ busy: false, note: 'The plan could not be made. Your current plan is unchanged. Please try again.', failed: true });
    } finally {
      busy.current = false;
    }
  }, []);

  const ruledOut = useMemo(() => findRuledOut(data, catalog, today), [data, catalog, today]);
  const replaceRuledOut = useCallback(async () => {
    if (busy.current) return;
    const { data: now, today: day } = store.get();
    const meals = findRuledOut(now, buildCatalog(now), day);
    if (!meals.length) return;
    busy.current = true;
    setPlanning({ busy: true, note: null, failed: false });
    try {
      // Hold everything else still, open only these meals, and let the planner fill the gaps.
      const open = new Set(meals.map((m) => mealKey(m.date, m.slot)));
      const held: Record<string, DayPlan> = {};
      for (const [date, dayPlan] of Object.entries(now.days)) {
        held[date] = Object.fromEntries(SLOTS.flatMap((s) => (dayPlan[s] && !open.has(mealKey(date, s)) ? [[s, { ...dayPlan[s]!, locked: true }]] : [])));
      }
      const last = meals.reduce((max, m) => (m.date > max ? m.date : max), day);
      const request = { start: day, days: daysBetween(day, addDays(last, 1)), seed: crypto.getRandomValues(new Uint32Array(1))[0]! };
      const result = await runJob({ type: 'plan', data: { ...now, days: held }, today: day, request });
      const picks = result.meals.filter((m) => open.has(mealKey(m.date, m.slot)));
      store.update((d) => picks.reduce((x, m) => setMeal(x, m.date, m.slot, { recipeId: m.meal.recipeId, status: 'planned', locked: false }), d), 'Meals replaced');
      setPlanning({ busy: false, note: null, failed: false });
    } catch {
      setPlanning({ busy: false, note: 'The meals could not be replaced. Please try again, or swap them one by one.', failed: true });
    } finally {
      busy.current = false;
    }
  }, []);

  const [entry, openEntry] = useState<PurchaseEntry | null>(null);
  const app = useMemo<App>(
    () => ({ data, today, thisWeek: weekOf(today, settings.weekStart), catalog, projection, budget, planning, plan, ruledOut, replaceRuledOut, entry, openEntry }),
    [data, today, settings.weekStart, catalog, projection, budget, planning, plan, ruledOut, replaceRuledOut, entry],
  );
  return <AppContext value={app}>{children}</AppContext>;
}

export const blankDraft = (today: string, patch: Partial<Draft> = {}): Draft => ({
  id: newId('buy'), date: today, store: 'walmart', lines: [], taxCents: 0, discountCents: 0, source: 'manual', receiptNumber: '', photoHash: '', ...patch,
});

/** Saving ideas for the current plan, worked out in the background and refreshed when the plan changes. */
export function useSavings(wanted: boolean): { ideas: SavingIdea[] | null; busy: boolean } {
  const { data, today, projection } = useApp();
  const [found, setFound] = useState<{ for: Projection; ideas: SavingIdea[] } | null>(null);
  useEffect(() => {
    if (!wanted || found?.for === projection) return;
    let current = true;
    const timer = setTimeout(() => {
      runJob({ type: 'savings', data, today })
        .catch(() => [] as ReturnType<typeof findSavings>)
        .then((ideas) => {
          if (current) setFound({ for: projection, ideas });
        });
    }, 250);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [wanted, projection, data, today, found]);
  return { ideas: found?.ideas ?? null, busy: wanted && found?.for !== projection };
}

// ---- Addresses ----------------------------------------------------------------------------------------------------------

export interface Route { page: string; params: URLSearchParams }

const readRoute = (): Route => {
  const [path = '', query = ''] = location.hash.replace(/^#\/?/, '').split('?');
  return { page: path || 'budget', params: new URLSearchParams(query) };
};

export function useRoute(): Route {
  const [route, setRoute] = useState(readRoute);
  useEffect(() => {
    const update = () => setRoute(readRoute());
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);
  return route;
}

export const go = (to: string) => {
  location.hash = `#/${to}`;
};
