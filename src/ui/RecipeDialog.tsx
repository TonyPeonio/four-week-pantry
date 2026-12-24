import { useState } from 'react';
import { newId, saveRecipe } from '../domain/commands.ts';
import { N, nutrientsOf } from '../domain/nutrition.ts';
import { SLOTS, type Recipe, type Slot } from '../domain/types.ts';
import { store } from '../storage/store.ts';
import { useApp } from './app-state.tsx';
import { FoodSelect } from './FoodSelect.tsx';
import { SLOT_NAME, cookingUnits, tidy } from './format.ts';
import { Button, Chips, Dialog, IconButton, Notice, NumberField, SelectField, Switch, TextField } from './parts.tsx';

interface Row { key: string; food: string; amount: number; unit: string }

/** A household's own recipe, typed in for however many servings it makes. */
export function RecipeDialog({ recipe, onClose }: { recipe: Recipe | null; onClose: () => void }) {
  const { catalog } = useApp();
  const [name, setName] = useState(recipe?.name ?? '');
  const [slots, setSlots] = useState<Slot[]>(recipe?.slots ?? ['dinner']);
  const [servings, setServings] = useState(recipe ? 1 : 4);
  const [active, setActive] = useState(recipe?.active ?? 15);
  const [total, setTotal] = useState(recipe?.total ?? 30);
  const [cooked, setCooked] = useState(recipe?.cooked ?? true);
  const [batch, setBatch] = useState(recipe?.batch ?? false);
  const [steps, setSteps] = useState(recipe?.steps.join('\n') ?? '');
  const [rows, setRows] = useState<Row[]>(() => recipe?.items.map((i) => ({ key: newId('row'), food: i.id, amount: tidy(i.grams, 1), unit: 'g' })) ?? [{ key: newId('row'), food: '', amount: NaN, unit: 'g' }]);
  const [problem, setProblem] = useState<string | null>(null);

  const gramsOf = (r: Row) => r.amount * (cookingUnits(catalog.ingredients.get(r.food)).find((u) => u.id === r.unit)?.grams ?? NaN);
  const setRow = (key: string, patch: Partial<Row>) => { setRows(rows.map((r) => (r.key === key ? { ...r, ...patch } : r))); setProblem(null); };
  const filled = rows.filter((r) => r.food);
  const items = filled.map((r) => ({ id: r.food, grams: tidy(gramsOf(r) / servings, 1) }));
  const sound = items.length > 0 && items.every((i) => i.grams >= 0.1 && i.grams <= 5000);
  const per = sound ? nutrientsOf(items, cooked) : null;

  const save = () => {
    const found = !name.trim() ? 'Give the recipe a name.'
      : !slots.length ? 'Choose at least one meal it suits.'
        : !filled.length ? 'Add at least one ingredient.'
          : !(servings > 0) ? 'Enter how many servings it makes.'
            : !sound ? 'Enter an amount for every ingredient.'
              : new Set(items.map((i) => i.id)).size !== items.length ? 'An ingredient is listed twice. Combine the amounts.'
                : per![N.kcal]! < 50 ? 'One serving comes to under 50 calories, which is too little to plan as a meal. Check the amounts and servings.'
                  : !(active >= 0 && total >= active) ? 'Total time must be at least the hands-on time.' : null;
    if (found) return setProblem(found);
    store.update((d) => saveRecipe(d, {
      id: recipe?.id ?? newId('recipe'), name: name.trim(), slots, items, active, total, quality: recipe?.quality ?? 3, cooked, batch,
      steps: steps.split('\n').map((s) => s.trim().slice(0, 1000)).filter(Boolean).slice(0, 40),
    }), 'Recipe saved');
    onClose();
  };

  return (
    <Dialog title={recipe ? 'Edit recipe' : 'Add your recipe'} wide onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button kind="primary" onClick={save}>Save recipe</Button></>}>
      <TextField label="Name" value={name} max={120} onChange={(v) => { setName(v); setProblem(null); }} />
      <Chips<Slot> legend="Good for" options={SLOTS.map((s) => ({ value: s, label: SLOT_NAME[s] }))} selected={slots} onToggle={(s) => setSlots(slots.includes(s) ? slots.filter((x) => x !== s) : [...slots, s])} />
      <div className="fields">
        <NumberField live label="Servings it makes" value={servings} min={0.5} max={50} onChange={setServings} hint={recipe ? 'Amounts below are for this many.' : undefined} />
        <NumberField live whole label="Hands-on time" suffix="min" value={active} min={0} max={1000} onChange={setActive} />
        <NumberField live whole label="Total time" suffix="min" value={total} min={0} max={3000} onChange={setTotal} />
      </div>
      <h3>Ingredients</h3>
      <p className="note">Amounts ready to cook: peeled, trimmed and drained.</p>
      <ul className="recipe-rows">
        {rows.map((r, i) => {
          const units = cookingUnits(catalog.ingredients.get(r.food));
          return (
            <li key={r.key}>
              <FoodSelect label={`Ingredient ${i + 1}`} value={r.food} onChange={(food) => setRow(r.key, { food, unit: cookingUnits(catalog.ingredients.get(food))[0]!.id })} />
              <NumberField live label="Amount" value={r.amount} min={0.01} max={50_000} onChange={(amount) => setRow(r.key, { amount })} />
              <SelectField label="Unit" value={units.some((u) => u.id === r.unit) ? r.unit : units[0]!.id} options={units.map((u) => ({ value: u.id, label: u.label }))} onChange={(unit) => setRow(r.key, { unit })} />
              {rows.length > 1 && <IconButton icon="trash" label={`Remove ingredient ${i + 1}`} onClick={() => setRows(rows.filter((x) => x.key !== r.key))} />}
            </li>
          );
        })}
      </ul>
      <Button icon="plus" small onClick={() => setRows([...rows, { key: newId('row'), food: '', amount: NaN, unit: 'g' }])}>Add an ingredient</Button>
      {per && Number.isFinite(per[N.kcal]) && <p className="note">One serving: about {Math.round(per[N.kcal]!).toLocaleString('en-US')} calories, {Math.round(per[N.protein]!)} g protein, {Math.round(per[N.fiber]!)} g fiber.</p>}
      <Switch label="Cooked with heat" checked={cooked} onChange={setCooked} />
      <Switch label="Keeps for three days" hint="It can be cooked once and eaten twice." checked={batch} onChange={setBatch} />
      <div className="field">
        <label htmlFor="recipe-steps">Steps, one per line</label>
        <textarea id="recipe-steps" rows={5} maxLength={20_000} value={steps} onChange={(e) => setSteps(e.target.value)} />
      </div>
      {problem && <Notice tone="bad" live>{problem}</Notice>}
    </Dialog>
  );
}
