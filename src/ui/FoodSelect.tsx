import type { ReactNode } from 'react';
import type { Category, Ingredient } from '../domain/types.ts';
import { useApp } from './app-state.tsx';
import { CATEGORY_NAME } from './format.ts';
import { SelectField } from './parts.tsx';

/** Every food the site knows, grouped as in the store. */
export function FoodSelect({ label, value, onChange, children, className, hint }: {
  label: ReactNode; value: string; onChange: (id: string) => void; children?: ReactNode; className?: string; hint?: ReactNode;
}) {
  const { catalog } = useApp();
  const groups = new Map<Category, Ingredient[]>();
  for (const i of catalog.ingredients.values()) groups.set(i.category, [...(groups.get(i.category) ?? []), i]);
  return (
    <SelectField {...{ label, value, onChange, hint, ...(className ? { className } : {}) }}>
      {children ?? <option value="">Choose a food</option>}
      {[...groups].map(([category, foods]) => (
        <optgroup key={category} label={CATEGORY_NAME[category]}>
          {foods.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
        </optgroup>
      ))}
    </SelectField>
  );
}
