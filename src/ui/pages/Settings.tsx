import { useRef, useState } from 'react';
import { PRICES_AS_OF } from '../../data/ingredients.ts';
import { dollars } from '../../domain/budget.ts';
import { recipeAllowed } from '../../domain/catalog.ts';
import { addPackage, deleteRecipe, removePackage, resetPrice, setPrice, updateSettings } from '../../domain/commands.ts';
import { DAY_NAMES, fullDate } from '../../domain/dates.ts';
import { LITRES_PER_CUBIC_FOOT } from '../../domain/defaults.ts';
import type { AppData, Avoid, Category, Recipe, Settings, StoreId } from '../../domain/types.ts';
import { InvalidData, readBackup } from '../../domain/validate.ts';
import { store } from '../../storage/store.ts';
import { runJob } from '../../worker/client.ts';
import { go, useApp, useRoute } from '../app-state.tsx';
import { FoodSelect } from '../FoodSelect.tsx';
import { AVOIDS, AVOID_NAME, CATEGORY_NAME, MODES, MODE_INFO, SLOT_NAME, STORE_NAME, minutes, shelfAmount, tidy, unitChoices } from '../format.ts';
import { saveBackupFile } from '../files.ts';
import { Household } from '../Household.tsx';
import { Button, Chips, Choice, Confirm, Dialog, Icon, MoneyField, Notice, NumberField, Panel, SelectField, Switch, TextField } from '../parts.tsx';
import { RecipeDialog } from '../RecipeDialog.tsx';

const TABS = [
  { id: 'budget', label: 'Budget' }, { id: 'household', label: 'Household' }, { id: 'food', label: 'Food and stores' }, { id: 'storage', label: 'Storage' },
  { id: 'prices', label: 'Prices' }, { id: 'recipes', label: 'Recipes' }, { id: 'data', label: 'Your data' },
] as const;

const set = (patch: Partial<Settings>, label?: string) => store.update((d) => updateSettings(d, patch), label);

export function SettingsPage() {
  const asked = useRoute().params.get('tab');
  const tab = TABS.find((t) => t.id === asked)?.id ?? 'budget';
  return (
    <>
      <nav className="tabs" aria-label="Settings sections">
        <ul>{TABS.map((t) => <li key={t.id}><a href={`#/settings?tab=${t.id}`} aria-current={t.id === tab ? 'page' : undefined}>{t.label}</a></li>)}</ul>
      </nav>
      {tab === 'budget' && <BudgetSettings />}
      {tab === 'household' && <Panel title="Household" note="Portions, calories and nutrient targets are worked out for each person. Changes apply to your plan and lists right away."><Household /></Panel>}
      {tab === 'food' && <FoodSettings />}
      {tab === 'storage' && <StorageSettings />}
      {tab === 'prices' && <Prices />}
      {tab === 'recipes' && <Recipes />}
      {tab === 'data' && <YourData />}
      {tab !== 'data' && <p className="note saved-note"><Icon name="check" size={16} />Changes are saved as you make them.</p>}
    </>
  );
}

export function BudgetSettings({ bare }: { bare?: boolean }) {
  const { data } = useApp();
  const s = data.settings;
  // Moving one end of a range past the other moves both, so a range can never be upside down.
  const low = (key: 'weeklyMinCents' | 'fourWeekTargetCents' | 'annualMinCents', other: 'weeklyMaxCents' | 'fourWeekUpperCents' | 'annualMaxCents') => (n: number) => set({ [key]: n, [other]: Math.max(n, s[other]) });
  const high = (key: 'weeklyMaxCents' | 'fourWeekUpperCents' | 'annualMaxCents', other: 'weeklyMinCents' | 'fourWeekTargetCents' | 'annualMinCents') => (n: number) => set({ [key]: n, [other]: Math.min(n, s[other]) });
  const matched = {
    fourWeekTargetCents: s.weeklyMinCents * 4, fourWeekUpperCents: s.weeklyMaxCents * 4, annualMinCents: s.weeklyMinCents * 52, annualMaxCents: s.weeklyMaxCents * 52,
  };
  const matches = (Object.keys(matched) as (keyof typeof matched)[]).every((k) => matched[k] === s[k]);
  const body = (
    <>
      <div className="fields">
        <MoneyField label="Usual week, from" value={s.weeklyMinCents} min={1} max={5000} onChange={low('weeklyMinCents', 'weeklyMaxCents')} />
        <MoneyField label="Usual week, up to" value={s.weeklyMaxCents} min={1} max={5000} onChange={high('weeklyMaxCents', 'weeklyMinCents')} />
        <MoneyField label="Four-week target" value={s.fourWeekTargetCents} min={1} max={20000} onChange={low('fourWeekTargetCents', 'fourWeekUpperCents')} />
        <MoneyField label="Four-week limit" value={s.fourWeekUpperCents} min={1} max={20000} onChange={high('fourWeekUpperCents', 'fourWeekTargetCents')} />
        <MoneyField label="Year, from" value={s.annualMinCents} min={1} max={260000} onChange={low('annualMinCents', 'annualMaxCents')} />
        <MoneyField label="Year, up to" value={s.annualMaxCents} min={1} max={260000} onChange={high('annualMaxCents', 'annualMinCents')} />
      </div>
      {!matches && (
        <p className="note">
          Your usual week comes to {dollars(matched.fourWeekTargetCents)}–{dollars(matched.fourWeekUpperCents)} over four weeks and {dollars(matched.annualMinCents)}–{dollars(matched.annualMaxCents)} a year.{' '}
          <button type="button" className="link" onClick={() => set(matched, 'Budget matched to your week')}>Use those amounts</button>
        </p>
      )}
      <Switch
        label="Flexible weeks" checked={s.flexibleWeekly} onChange={(flexibleWeekly) => set({ flexibleWeekly })}
        hint="A week may go over your usual amount when a bulk buy lowers the four-week cost. Turn this off to hold every week near your usual amount."
      />
    </>
  );
  if (bare) return body;
  return <Panel title="Grocery budget" note="The four-week total always covers this week and the three before it. If food needs cost more than the budget, the site says so and never cuts nutrition to fit.">{body}</Panel>;
}

export function FoodChoices() {
  const { data } = useApp();
  const s = data.settings;
  return (
    <Chips<Avoid>
      legend="Foods to leave out" hint="For allergies, diet or taste. Recipes that contain these are never planned."
      options={AVOIDS.map((a) => ({ value: a, label: AVOID_NAME[a] }))} selected={s.avoid}
      onToggle={(a) => store.update((d) => updateSettings(d, { avoid: d.settings.avoid.includes(a) ? d.settings.avoid.filter((x) => x !== a) : [...d.settings.avoid, a] }))}
    />
  );
}

function FoodSettings() {
  const { data, catalog } = useApp();
  const s = data.settings;
  const setStore = (id: 'costco' | 'walmart', on: boolean) => {
    const stores = { ...s.stores, [id]: on };
    if (stores.costco || stores.walmart) set({ stores }, `${STORE_NAME[id]} ${on ? 'added' : 'removed'}`);
  };
  return (
    <>
      <Panel title="How meals are chosen">
        <Choice legend="Planning mode" value={s.mode} options={MODES.map((m) => ({ value: m, label: MODE_INFO[m].name }))} onChange={(mode) => set({ mode })} />
        <p className="note">{MODE_INFO[s.mode].blurb} Every mode meets the same nutrition targets.</p>
        <FoodChoices />
        <Notice tone="warning">Always read the label if someone has an allergy. Recipes are filtered by typical ingredients, and brands differ.</Notice>
        <FoodSelect
          label="Also leave out a single food" value=""
          onChange={(id) => id && set({ excludedIngredients: [...new Set([...s.excludedIngredients, id])] }, `${catalog.ingredients.get(id)!.name} left out`)}
        />
        {s.excludedIngredients.length > 0 && (
          <ul className="removable">
            {s.excludedIngredients.map((id) => (
              <li key={id}>{catalog.ingredients.get(id)?.name}<button type="button" aria-label={`Allow ${catalog.ingredients.get(id)?.name} again`} onClick={() => set({ excludedIngredients: s.excludedIngredients.filter((x) => x !== id) })}><Icon name="close" size={14} /></button></li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel title="Stores and shopping day">
        <Switch label="Shop at Walmart" checked={s.stores.walmart} disabled={!s.stores.costco} onChange={(on) => setStore('walmart', on)} />
        <Switch label="Shop at Costco" checked={s.stores.costco} disabled={!s.stores.walmart} onChange={(on) => setStore('costco', on)} hint="The membership fee is not included in any cost shown here." />
        <div className="fields">
          {s.stores.costco && s.stores.walmart && (
            <SelectField label="Costco trips" value={String(s.costcoEveryWeeks)} options={[1, 2, 3, 4, 6, 8].map((n) => ({ value: String(n), label: n === 1 ? 'Every week' : `Every ${n} weeks` }))} onChange={(n) => set({ costcoEveryWeeks: Number(n) })} />
          )}
          <SelectField
            label="Weeks start on" hint="Your shopping day. Past purchases are regrouped to match." value={String(s.weekStart)} options={DAY_NAMES.map((d, i) => ({ value: String(i), label: d }))}
            onChange={(n) => set({ weekStart: Number(n) }, 'Shopping day changed')}
          />
          <NumberField label="Sales tax on groceries" suffix="%" value={s.groceryTaxPct} min={0} max={25} onChange={(groceryTaxPct) => set({ groceryTaxPct })} hint="Most states charge none." />
        </div>
        <Choice legend="Units" value={s.units} options={[{ value: 'us', label: 'Pounds and ounces' }, { value: 'metric', label: 'Grams and kilograms' }]} onChange={(units) => set({ units })} />
      </Panel>
    </>
  );
}

function StorageSettings() {
  const { data } = useApp();
  const s = data.settings;
  const us = s.units === 'us';
  const factor = us ? LITRES_PER_CUBIC_FOOT : 1;
  const field = (key: 'freezerLitres' | 'fridgeLitres' | 'pantryLitres', label: string, hint: string) => (
    <NumberField label={label} hint={hint} suffix={us ? 'cu ft' : 'L'} digits={us ? 1 : 0} value={s[key] / factor} min={0} max={us ? 60 : 1700} onChange={(n) => set({ [key]: n * factor })} />
  );
  return (
    <Panel title="Room for groceries" note="Bulk buys are limited to what fits. Count only the space you would give to groceries.">
      <div className="fields">
        {field('freezerLitres', 'Freezer', us ? 'A fridge-top freezer has 3 to 5 cu ft. A small chest freezer adds 5 to 7.' : 'A fridge-top freezer has 85 to 140 L. A small chest freezer adds 140 to 200.')}
        {field('fridgeLitres', 'Fridge', us ? 'Most family fridges have 12 to 18 cu ft in all.' : 'Most family fridges have 340 to 500 L in all.')}
        {field('pantryLitres', 'Pantry and cupboards', us ? 'One cabinet shelf is about 2 cu ft.' : 'One cabinet shelf is about 55 L.')}
        <NumberField label="Longest supply to keep" suffix="weeks" whole value={s.maxSupplyWeeks} min={1} max={52} onChange={(maxSupplyWeeks) => set({ maxSupplyWeeks })} hint="Bulk packages that last longer than this are not suggested." />
      </div>
    </Panel>
  );
}

const PRICE_SOURCE = { manual: 'You set this', receipt: 'From your receipt' } as const;

function Prices() {
  const { data, today, catalog } = useApp();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<Category>('meat');
  const [adding, setAdding] = useState(false);
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const foods = [...catalog.ingredients.values()].filter((i) => (words.length ? words.every((w) => i.name.toLowerCase().includes(w)) : i.category === category));
  const used = [...new Set([...catalog.ingredients.values()].map((i) => i.category))];
  return (
    <Panel
      title="Prices" action={<Button icon="plus" onClick={() => setAdding(true)}>Add a package</Button>}
      note={`Neither store publishes live prices, so these start as estimates from ${fullDate(PRICES_AS_OF)}. The price on every purchase you confirm replaces the estimate, or you can type your own.`}
    >
      <div className="fields">
        <TextField label="Search foods" type="search" value={search} onChange={setSearch} />
        {!words.length && <SelectField label="Show" value={category} options={used.map((c) => ({ value: c, label: CATEGORY_NAME[c] }))} onChange={setCategory} />}
      </div>
      {foods.length === 0 && <p className="note">No food matches that search.</p>}
      <ul className="prices">
        {foods.map((f) => (
          <li key={f.id}>
            <h3>{f.name}</h3>
            <ul>
              {(catalog.packsOf.get(f.id) ?? []).map((p) => (
                <li key={p.id}>
                  <span><i className={`swatch ${p.store}`} aria-hidden="true" />{STORE_NAME[p.store]}, {p.label}<small>{p.custom ? `Added by you, ${shelfAmount(f, p.grams, data.settings.units)}. ` : ''}{p.override ? `${PRICE_SOURCE[p.override.source]}, ${fullDate(p.override.date)}` : p.custom ? '' : p.checked ? 'Estimate, checked against published prices' : 'General estimate'}</small></span>
                  <MoneyField label={<span className="sr">Price of {f.name}, {STORE_NAME[p.store]} {p.label}</span>} value={p.cents} min={0.01} onChange={(cents) => store.update((d) => setPrice(d, p.id, cents, today), 'Price changed')} />
                  {p.custom ? <Button small kind="quiet" onClick={() => store.update((d) => removePackage(d, p.id), 'Package removed')}>Remove</Button>
                    : p.override && <Button small kind="quiet" onClick={() => store.update((d) => resetPrice(d, p.id), 'Price reset')}>Reset</Button>}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
      {adding && <PackageDialog onClose={() => setAdding(false)} />}
    </Panel>
  );
}

function PackageDialog({ onClose }: { onClose: () => void }) {
  const { data, catalog } = useApp();
  const [food, setFood] = useState('');
  const [storeId, setStoreId] = useState<StoreId>('walmart');
  const [label, setLabel] = useState('');
  const [size, setSize] = useState(NaN);
  const [cents, setCents] = useState(NaN);
  const [bulk, setBulk] = useState(false);
  const choices = unitChoices(catalog.ingredients.get(food), data.settings.units);
  const [unitId, setUnitId] = useState(choices[0]!.id);
  const unit = choices.find((u) => u.id === unitId) ?? choices[0]!;
  const ready = food && label.trim() && size > 0 && cents > 0;
  return (
    <Dialog title="Add a package" onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button kind="primary" disabled={!ready} onClick={() => {
      store.update((d) => addPackage(d, { ingredientId: food, store: storeId, label: label.trim(), grams: tidy(size * unit.grams, 1), cents, ...(bulk ? { bulk: true } : {}) }), 'Package added');
      onClose();
    }}>Add package</Button></>}>
      <p className="note">For a size or brand you buy that is not listed. Shopping lists will use it when it is the best choice.</p>
      <div className="fields">
        <FoodSelect label="Food" value={food} onChange={(id) => { setFood(id); setUnitId(unitChoices(catalog.ingredients.get(id), data.settings.units)[0]!.id); }} />
        <SelectField<StoreId> label="Store" value={storeId} options={(['walmart', 'costco', 'other'] as const).map((s) => ({ value: s, label: STORE_NAME[s] }))} onChange={(s) => { setStoreId(s); setBulk(s === 'costco'); }} />
        <TextField label="Description" value={label} max={120} placeholder="Store brand, 3 lb bag" onChange={setLabel} />
        <div className="pair">
          <NumberField live label="Size" value={size} min={0.001} max={10000} onChange={setSize} />
          <SelectField label="Unit" value={unit.id} options={choices.map((u) => ({ value: u.id, label: u.label }))} onChange={setUnitId} />
        </div>
        <MoneyField live label="Price" value={cents} min={0.01} onChange={setCents} />
      </div>
      <Switch label="Bulk size" checked={bulk} onChange={setBulk} hint="Bulk sizes are only suggested when you would finish them in time." />
    </Dialog>
  );
}

function Recipes() {
  const { data, catalog } = useApp();
  const s = data.settings;
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Recipe | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Recipe | null>(null);
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const recipes = [...catalog.recipes.values()]
    .filter((r) => words.every((w) => `${r.name} ${r.items.map((i) => catalog.ingredients.get(i.id)?.name).join(' ')}`.toLowerCase().includes(w)))
    .sort((a, b) => Number(b.custom ?? false) - Number(a.custom ?? false) || a.name.localeCompare(b.name));
  const toggle = (key: 'favoriteRecipes' | 'excludedRecipes', id: string) => store.update((d) => updateSettings(d, {
    [key]: d.settings[key].includes(id) ? d.settings[key].filter((x) => x !== id) : [...d.settings[key], id],
  }));
  return (
    <Panel title="Recipes" note="Favorites are planned more often. Turn a recipe off and it will not be planned again." action={<Button icon="plus" onClick={() => setEditing('new')}>Add your recipe</Button>}>
      <TextField label="Search by name or ingredient" type="search" value={search} onChange={setSearch} />
      <ul className="recipes">
        {recipes.map((r) => {
          const off = s.excludedRecipes.includes(r.id);
          const blocked = !off && !recipeAllowed(catalog, r);
          return (
            <li key={r.id} className={off || blocked ? 'off' : ''}>
              <div>
                <strong>{r.name}</strong>
                <small>{r.slots.map((x) => SLOT_NAME[x]).join(' or ')}, {minutes(r.total)}{r.custom ? ', yours' : ''}{blocked ? '. Contains something you leave out' : ''}</small>
              </div>
              <button type="button" className="icon-button" aria-pressed={s.favoriteRecipes.includes(r.id)} aria-label={`Favorite: ${r.name}`} title="Favorite" onClick={() => toggle('favoriteRecipes', r.id)}><Icon name="star" /></button>
              <label className="mini-switch"><input type="checkbox" role="switch" checked={!off} aria-label={`Plan ${r.name}`} onChange={() => toggle('excludedRecipes', r.id)} /><span aria-hidden="true">{off ? 'Off' : 'On'}</span></label>
              {r.custom && <><Button small kind="quiet" icon="edit" onClick={() => setEditing(r)}>Edit</Button><Button small kind="quiet" icon="trash" onClick={() => setDeleting(r)}>Delete</Button></>}
            </li>
          );
        })}
      </ul>
      {editing && <RecipeDialog recipe={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      {deleting && (
        <Confirm title={`Delete ${deleting.name}?`} action="Delete recipe" danger onClose={() => setDeleting(null)} onConfirm={() => store.update((d) => deleteRecipe(d, deleting.id), 'Recipe deleted')}>
          <p>It will be taken out of upcoming meals. Meals already eaten stay in your records.</p>
        </Confirm>
      )}
    </Panel>
  );
}

function YourData() {
  const { data } = useApp();
  const picker = useRef<HTMLInputElement>(null);
  const [restoring, setRestoring] = useState<AppData | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [asking, setAsking] = useState<'demo' | 'erase' | null>(null);
  const [busy, setBusy] = useState(false);
  const open = async (file: File) => {
    setProblem(null);
    try {
      setRestoring(readBackup(await file.text()));
    } catch (error) {
      setProblem(error instanceof InvalidData ? error.message : 'This file could not be read.');
    } finally {
      if (picker.current) picker.current.value = '';
    }
  };
  return (
    <>
      <Panel title="Backup" note="Everything you enter is kept in this browser on this device. It is not sent anywhere, and it does not sync. Clearing your browser’s site data deletes it.">
        <div className="row">
          <Button kind="primary" icon="file" onClick={() => saveBackupFile(data)}>Save a backup file</Button>
          <Button icon="undo" onClick={() => picker.current?.click()}>Restore from a backup</Button>
          <input ref={picker} className="sr" type="file" accept="application/json,.json" aria-label="Backup file" tabIndex={-1} onChange={(e) => { const f = e.target.files?.[0]; if (f) void open(f); }} />
        </div>
        <p className="note">To use another device, save a backup here and restore it there.</p>
        {problem && <Notice tone="bad" live title="That file was not restored">{problem} Your current data is unchanged.</Notice>}
      </Panel>
      <Panel title="Demo household" note="Four weeks of made-up purchases, meals and pantry records, to see how everything works.">
        <Button busy={busy} onClick={() => setAsking('demo')}>Open the demo</Button>
      </Panel>
      <Panel title="Start over">
        <p className="note">Deletes your household, plans, purchases and pantry from this browser.</p>
        <Button kind="danger" icon="trash" onClick={() => setAsking('erase')}>Erase everything</Button>
      </Panel>
      <Panel title="What the numbers are based on">
        <ul className="reasons">
          <li>Prices are estimates until your own purchases replace them. The site cannot see live prices, sales or stock at Costco or Walmart.</li>
          <li>Nutrition comes from USDA FoodData Central. Targets are the National Academies’ Dietary Reference Intakes, with calories from the Mifflin-St Jeor and EER equations.</li>
          <li>Storage times follow USDA FoodKeeper guidance. When in doubt, throw it out.</li>
          <li>This is a planning tool, not medical advice. For a medical diet or pregnancy, use targets from your clinician.</li>
        </ul>
      </Panel>
      {restoring && (
        <Confirm title="Replace your data with this backup?" action="Restore backup" danger onClose={() => setRestoring(null)} onConfirm={() => { store.update(() => restoring, 'Backup restored'); go('budget'); }}>
          <p>The backup has {restoring.purchases.length} purchases, {restoring.foodLogs.length} eaten meals and {restoring.members.length} people. It replaces what is in this browser now.</p>
        </Confirm>
      )}
      {asking === 'demo' && (
        <Confirm
          title="Replace your data with the demo?" action="Open the demo" danger onClose={() => setAsking(null)}
          onConfirm={() => {
            setBusy(true);
            runJob({ type: 'demo', today: store.get().today }).then((demo) => { store.update(() => demo, 'Demo opened'); go('budget'); })
              .catch(() => setProblem('The demo could not be opened.')).finally(() => setBusy(false));
          }}
        >
          <p>The demo takes the place of what is in this browser. Save a backup first if you want to come back to it.</p>
        </Confirm>
      )}
      {asking === 'erase' && (
        <Confirm title="Erase everything?" action="Erase everything" danger onClose={() => setAsking(null)} onConfirm={() => void store.eraseAll().then(() => go('budget'))}>
          <p>This cannot be undone. {data.purchases.length} purchases and {data.foodLogs.length} eaten meals will be deleted from this browser. A backup file you saved earlier is not affected.</p>
        </Confirm>
      )}
    </>
  );
}
