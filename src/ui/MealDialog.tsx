import { useState } from 'react';
import { recipeAllowed, recipeItems, recipeKcal, recipeNutrients, usualCentsPerGram } from '../domain/catalog.ts';
import { logMeal, setMeal, unlogMeal, updateSettings } from '../domain/commands.ts';
import { addDays, longDay, shortDate } from '../domain/dates.ts';
import { N } from '../domain/nutrition.ts';
import { mealKey, portionsFor, purchasedGrams } from '../domain/shopping.ts';
import { SLOTS, type Recipe, type Slot } from '../domain/types.ts';
import { store } from '../storage/store.ts';
import { useApp } from './app-state.tsx';
import { SLOT_NAME, cookAmount, fraction, minutes, money, percent } from './format.ts';
import { Button, Dialog, Empty, Icon, Notice, Stepper, TextField } from './parts.tsx';

export function MealDialog({ date, slot, onClose }: { date: string; slot: Slot; onClose: () => void }) {
  const { data, today, catalog } = useApp();
  const meal = data.days[date]?.[slot];
  const log = data.foodLogs.find((l) => mealKey(l.date, l.slot) === mealKey(date, slot));
  const recipe = catalog.recipes.get(log?.recipeId ?? meal?.recipeId ?? '');
  const out = !log && meal?.status === 'out';
  const [view, setView] = useState<'meal' | 'swap' | 'eaten'>(recipe || log || out ? 'meal' : 'swap');
  const when = `${SLOT_NAME[slot]}, ${longDay(date)} ${shortDate(date)}`;

  const items = recipe ? recipeItems(recipe, data.settings, log?.subs ?? meal?.subs) : [];
  const base = recipe ? recipeNutrients(recipe, items) : [];
  const planned = recipe ? portionsFor(data.members, slot, base[N.kcal]!) : {};
  const portions = log?.portions ?? planned;
  /** How much of the planned portion each person ate; 1 is all of it. */
  const [eaten, setEaten] = useState<Record<string, number>>({});
  const servings = Object.values(portions).reduce((sum, p) => sum + p, 0);

  const change = (label: string, patch: Parameters<typeof setMeal>[3]) => store.update((d) => setMeal(d, date, slot, patch), label);

  if (view === 'swap') {
    return <Picker when={when} current={meal?.recipeId ?? null} slot={slot} onBack={recipe ? () => setView('meal') : undefined} onClose={onClose} onPick={(r) => {
      change(`${r.name} chosen`, { recipeId: r.id, status: 'planned', locked: true });
      setView('meal');
    }} onOut={() => { change('Marked as eating out', { status: 'out' }); onClose(); }} />;
  }

  if (view === 'eaten' && recipe) {
    const share = (id: string) => eaten[id] ?? 1;
    return (
      <Dialog
        title="Who ate how much?" onClose={onClose}
        footer={(
          <>
            <Button onClick={() => setView('meal')}>Back</Button>
            <Button
              kind="primary" icon="check"
              onClick={() => {
                const final = Object.fromEntries(data.members.map((m) => [m.id, (planned[m.id] ?? 0) * share(m.id)]));
                store.update((d) => logMeal(d, catalog, date, slot, today, new Date().toISOString(), final), 'Meal marked as eaten');
                onClose();
              }}
            >Mark as eaten</Button>
          </>
        )}
      >
        <p>Each person starts at their planned portion of {recipe.name.toLowerCase()}. Change anyone who ate more, less or none.</p>
        <ul className="eaters">
          {data.members.map((m) => (
            <li key={m.id}>
              <span>{m.name}</span>
              <Stepper label={`${m.name}’s portion`} value={share(m.id)} min={0} max={3} step={0.25} format={percent} onChange={(n) => setEaten({ ...eaten, [m.id]: n })} />
              <Button small kind="quiet" onClick={() => setEaten({ ...eaten, [m.id]: 0 })} disabled={share(m.id) === 0}>None</Button>
            </li>
          ))}
        </ul>
        <p className="note">100% is the planned portion. The food comes out of your pantry, oldest first.</p>
      </Dialog>
    );
  }

  const onHand = (id: string) => data.lots.reduce((sum, l) => sum + (l.ingredientId === id && l.expires >= date ? l.grams : 0), 0);
  const needs = recipe ? purchasedGrams(catalog, items, servings) : new Map<string, number>();
  const cookedWith = recipe?.batch && !log ? [-3, -2, -1, 1, 2, 3].flatMap((d) => SLOTS.filter((s) => {
    const other = data.days[addDays(date, d)]?.[s];
    return other?.recipeId === recipe.id && other.status === 'planned';
  }).map((s) => `${longDay(addDays(date, d))} ${SLOT_NAME[s].toLowerCase()}`)) : [];
  const favorite = recipe && data.settings.favoriteRecipes.includes(recipe.id);
  const editable = !log;

  return (
    <Dialog
      title={log ? log.recipeName : out ? 'Not eating at home' : recipe?.name ?? 'No meal'} onClose={onClose} wide
      footer={(
        <>
          {log && <Button icon="undo" onClick={() => store.update((d) => unlogMeal(d, log.id), 'Meal unmarked')}>Not eaten after all</Button>}
          {editable && !out && recipe && date >= today && <Button icon={meal?.locked ? 'unlock' : 'lock'} onClick={() => change(meal?.locked ? 'Meal unlocked' : 'Meal locked', { locked: !meal?.locked })}>{meal?.locked ? 'Unlock' : 'Lock'}</Button>}
          {editable && <Button icon="swap" onClick={() => setView('swap')}>{recipe && !out ? 'Swap' : 'Choose a meal'}</Button>}
          {editable && !out && recipe && <Button icon="out" onClick={() => { change('Marked as eating out', { status: 'out' }); onClose(); }}>Eating out</Button>}
          {editable && out && recipe && <Button icon="undo" onClick={() => change('Back on the plan', { status: 'planned' })}>Eating at home</Button>}
          {editable && !out && recipe && date <= today && <Button kind="primary" icon="check" onClick={() => setView('eaten')}>Mark as eaten</Button>}
        </>
      )}
    >
      <p className="note">
        {when}{recipe && !out ? `. ${minutes(recipe.total)} in all, ${recipe.active} hands-on.` : '.'}
        {meal?.locked && !log && ' Locked, so a new plan will not change it.'}
      </p>
      {log && <Notice tone="good" title="Eaten">{log.untracked.length > 0 ? `Not in your pantry records: ${log.untracked.map((u) => catalog.ingredients.get(u.ingredientId)?.name.toLowerCase()).join(', ')}. Their cost is estimated.` : 'The ingredients were taken from your pantry.'}</Notice>}
      {out && <p>Nothing is bought or counted for this meal.</p>}
      {recipe && !out && (
        <>
          {cookedWith.length > 0 && <Notice tone="info">Also planned for {cookedWith.join(' and ')}. Cook both at once, chill within two hours, and reheat to 165°F.</Notice>}
          <div className="meal-columns">
            <section>
              <h3>Ingredients for {data.members.length === 1 ? 'one' : 'everyone'}</h3>
              <ul className="ingredients">
                {items.map((item) => {
                  const food = catalog.ingredients.get(item.id);
                  if (!food) return null;
                  const swapped = Object.entries(log?.subs ?? meal?.subs ?? {}).find(([, to]) => to === item.id);
                  return (
                    <li key={item.id}>
                      <span>{food.name}{swapped && <small>instead of {catalog.ingredients.get(swapped[0])?.name.toLowerCase()}</small>}</span>
                      <span>{cookAmount(food, item.grams * servings, data.settings.units)}</span>
                      {!log && <span className={`have ${onHand(item.id) >= (needs.get(item.id) ?? 0) - 1 ? 'yes' : ''}`}>{onHand(item.id) >= (needs.get(item.id) ?? 0) - 1 ? 'at home' : 'to buy'}</span>}
                    </li>
                  );
                })}
              </ul>
              {meal?.subs && editable && <Button small kind="quiet" icon="undo" onClick={() => store.update((d) => {
                const { subs: _gone, ...rest } = d.days[date]![slot]!;
                return { ...d, days: { ...d.days, [date]: { ...d.days[date], [slot]: rest } } };
              }, 'Swap removed')}>Use the original ingredient</Button>}
            </section>
            <section>
              <h3>Each person’s portion</h3>
              <table className="portions">
                <thead><tr><th scope="col">Person</th><th scope="col">Share</th><th scope="col">Calories</th><th scope="col">Protein</th></tr></thead>
                <tbody>
                  {data.members.map((m) => {
                    const p = portions[m.id] ?? 0;
                    return (
                      <tr key={m.id}>
                        <th scope="row">{m.name}</th>
                        <td>{servings ? percent(p / servings) : '0%'}<small>{fraction(p)} serving{p > 1.12 ? 's' : ''}</small></td>
                        <td>{Math.round(base[N.kcal]! * p).toLocaleString('en-US')}</td><td>{Math.round(base[N.protein]! * p)} g</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <p className="note">Share of the finished dish, set by each person’s own calorie needs.</p>
            </section>
          </div>
          <h3>Steps</h3>
          <ol className="steps">{recipe.steps.map((s) => <li key={s}>{s}</li>)}</ol>
          <div className="row">
            <Button small kind="quiet" icon="star" aria-pressed={favorite} onClick={() => store.update((d) => {
              const list = d.settings.favoriteRecipes;
              return updateSettings(d, { favoriteRecipes: list.includes(recipe.id) ? list.filter((r) => r !== recipe.id) : [...list, recipe.id] });
            })}>{favorite ? 'A favorite. Remove' : 'Add to favorites'}</Button>
            <Button small kind="quiet" icon="close" onClick={() => store.update((d) => updateSettings(d, {
              excludedRecipes: d.settings.excludedRecipes.includes(recipe.id) ? d.settings.excludedRecipes.filter((r) => r !== recipe.id) : [...d.settings.excludedRecipes, recipe.id],
            }), 'Recipe choice changed')}>{data.settings.excludedRecipes.includes(recipe.id) ? 'Allow in new plans again' : 'Do not plan this again'}</Button>
          </div>
        </>
      )}
    </Dialog>
  );
}

function Picker({ when, current, slot, onBack, onClose, onPick, onOut }: {
  when: string; current: string | null; slot: Slot; onBack?: (() => void) | undefined; onClose: () => void; onPick: (r: Recipe) => void; onOut: () => void;
}) {
  const { data, catalog } = useApp();
  const [search, setSearch] = useState('');
  const { favoriteRecipes } = data.settings;
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const choices = [...catalog.recipes.values()]
    .filter((r) => r.id !== current && r.slots.includes(slot) && recipeAllowed(catalog, r))
    .map((r) => {
      const items = recipeItems(r, data.settings);
      const servings = Object.values(portionsFor(data.members, slot, recipeKcal(r, items))).reduce((a, b) => a + b, 0);
      let cents = 0;
      for (const [id, grams] of purchasedGrams(catalog, items, servings)) cents += grams * usualCentsPerGram(catalog, id);
      return { r, cents, text: `${r.name} ${items.map((i) => catalog.ingredients.get(i.id)?.name).join(' ')}`.toLowerCase() };
    })
    .filter((c) => words.every((w) => c.text.includes(w)))
    .sort((a, b) => Number(favoriteRecipes.includes(b.r.id)) - Number(favoriteRecipes.includes(a.r.id)) || a.cents - b.cents);
  return (
    <Dialog title="Choose a meal" wide onClose={onClose} footer={<>{onBack && <Button onClick={onBack}>Back</Button>}<Button icon="out" onClick={onOut}>Not eating at home</Button></>}>
      <p className="note">{when}. A meal you pick is locked, so a new plan keeps it.</p>
      <TextField label="Search by meal or ingredient" type="search" value={search} onChange={setSearch} />
      {choices.length === 0 && <Empty title="Nothing matches">Try another word, or allow more foods in Settings.</Empty>}
      <ul className="picker">
        {choices.map(({ r, cents }) => (
          <li key={r.id}>
            <button type="button" onClick={() => onPick(r)}>
              <strong>{r.name}{favoriteRecipes.includes(r.id) && <Icon name="star" size={14} />}</strong>
              <span>{minutes(r.total)}, about {money(cents)} for everyone</span>
            </button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
