import { useState } from 'react';
import { addOnHand, correctLot, moveLot, takeFromLot, useBy } from '../../domain/commands.ts';
import { addDays, daysBetween, isISODate, shortDate } from '../../domain/dates.ts';
import type { EventType, Ingredient, Location, Lot } from '../../domain/types.ts';
import { store } from '../../storage/store.ts';
import { useApp } from '../app-state.tsx';
import { FoodSelect } from '../FoodSelect.tsx';
import { PLACE_NAME, count, money, percent, shelfAmount, tidy, unitChoices, unitFor } from '../format.ts';
import { Button, Choice, DateField, Dialog, Empty, Meter, Notice, NumberField, Panel, SelectField } from '../parts.tsx';

const PLACES: readonly Location[] = ['fridge', 'freezer', 'pantry'];
const EVENT_NAME: Record<EventType, string> = { purchase: 'Bought', onhand: 'Added', eaten: 'Eaten in a meal', used: 'Used', waste: 'Thrown away', adjust: 'Corrected' };
const SOON_DAYS = 4;

export function PantryPage() {
  const { data, today, catalog, budget } = useApp();
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const { units } = data.settings;
  const lots = data.lots.filter((l) => l.grams > 0).sort((a, b) => (a.expires < b.expires ? -1 : a.expires > b.expires ? 1 : 0));
  const expired = lots.filter((l) => l.expires < today);
  const good = lots.filter((l) => l.expires >= today);
  const food = (l: Lot) => catalog.ingredients.get(l.ingredientId)!;
  const capacity: Record<Location, number> = { fridge: data.settings.fridgeLitres, freezer: data.settings.freezerLitres, pantry: data.settings.pantryLitres };
  const selected = lots.find((l) => l.id === open);
  const recent = data.events.map((e, i) => ({ e, i })).sort((a, b) => (a.e.date > b.e.date ? -1 : a.e.date < b.e.date ? 1 : b.i - a.i)).slice(0, 25);

  return (
    <>
      <Panel
        title={`${money(budget.inventoryCents)} of food on hand`} note="Valued at what you paid, or at estimated prices for food you added by hand."
        action={<Button kind="primary" icon="plus" onClick={() => setAdding(true)}>Add food you have</Button>}
      >
        <ul className="places">
          {PLACES.map((p) => {
            const used = good.filter((l) => l.location === p).reduce((sum, l) => sum + (l.grams / 1000) * food(l).litresPerKg, 0);
            const share = capacity[p] > 0 ? used / capacity[p] : 0;
            return (
              <li key={p}>
                <strong>{PLACE_NAME[p]}</strong><span>{percent(share)} full</span>
                <Meter share={share} tone={share > 1 ? 'bad' : share > 0.9 ? 'warning' : 'good'} label={`${PLACE_NAME[p]} space used`} />
              </li>
            );
          })}
        </ul>
        <p className="note">Space is an estimate for groceries only. Set yours in <a href="#/settings?tab=storage">Settings</a>.</p>
      </Panel>

      {expired.length > 0 && (
        <Notice
          tone="warning" title={`${count(expired.length, 'item')} past the use-by date`}
          action={<Button small icon="trash" onClick={() => store.update((d) => expired.reduce((x, l) => takeFromLot(x, l.id, l.grams, 'waste', today), d), 'Recorded as thrown away')}>Throw {expired.length === 1 ? 'it' : 'all'} away</Button>}
        >
          {[...new Set(expired.map((l) => food(l).name))].join('; ')}. These no longer count as food for meals. If something is still good, open it below and correct the date.
        </Notice>
      )}

      {lots.length === 0 && (
        <Panel title="Your pantry is empty">
          <Empty title="Nothing recorded yet" action={<Button icon="plus" onClick={() => setAdding(true)}>Add food you have</Button>}>
            Purchases you confirm are added here on their own. Add what is already in your kitchen so you do not buy it again.
          </Empty>
        </Panel>
      )}

      {PLACES.map((p) => {
        const here = lots.filter((l) => l.location === p);
        if (!here.length) return null;
        return (
          <Panel key={p} title={PLACE_NAME[p]} note={`${count(here.length, 'item')}, oldest first`}>
            <ul className="lots">
              {here.map((l) => {
                const days = daysBetween(today, l.expires);
                return (
                  <li key={l.id}>
                    <button type="button" onClick={() => setOpen(l.id)}>
                      <strong>{food(l).name}</strong>
                      <span>{shelfAmount(food(l), l.grams, units)}</span>
                      <span className={days < 0 ? 'bad' : days <= SOON_DAYS ? 'soon' : ''}>
                        {days < 0 ? `Past ${shortDate(l.expires)}` : days === 0 ? 'Use today' : days <= SOON_DAYS ? `Use within ${count(days, 'day')}` : `Use by ${shortDate(l.expires)}${days > 300 ? ` ${l.expires.slice(0, 4)}` : ''}`}
                      </span>
                      <span className="amount">{money(l.grams * l.centsPerGram)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </Panel>
        );
      })}

      {recent.length > 0 && (
        <Panel title="Recent changes">
          <details className="as-table">
            <summary>Show the last {recent.length}</summary>
            <div className="scroll" tabIndex={0} role="region" aria-label="Recent pantry changes">
              <table>
                <thead><tr><th scope="col">Date</th><th scope="col">Food</th><th scope="col">What happened</th><th scope="col">Amount</th></tr></thead>
                <tbody>{recent.map(({ e }) => {
                  const i = catalog.ingredients.get(e.ingredientId)!;
                  return <tr key={e.id}><td>{shortDate(e.date)}</td><th scope="row">{i.name}</th><td>{EVENT_NAME[e.type]}</td><td>{e.type === 'adjust' ? (e.grams > 0 ? '+' : '−') : ''}{shelfAmount(i, Math.abs(e.grams), units)}</td></tr>;
                })}</tbody>
              </table>
            </div>
          </details>
        </Panel>
      )}

      {selected && <LotDialog key={selected.id} lot={selected} onClose={() => setOpen(null)} />}
      {adding && <AddDialog onClose={() => setAdding(false)} />}
    </>
  );
}

function LotDialog({ lot, onClose }: { lot: Lot; onClose: () => void }) {
  const { data, today, catalog } = useApp();
  const food = catalog.ingredients.get(lot.ingredientId)!;
  const choices = unitChoices(food, data.settings.units);
  const [action, setAction] = useState<'used' | 'waste' | 'correct'>('used');
  const [unitId, setUnitId] = useState(() => unitFor(choices, lot.grams));
  const unit = choices.find((u) => u.id === unitId)!;
  const [amount, setAmount] = useState(tidy(lot.grams / unit.grams));
  const [expires, setExpires] = useState(lot.expires);
  const full = tidy(lot.grams / unit.grams);
  const places = PLACES.filter((p) => p !== lot.location && food.life[p] !== undefined);
  const ready = Number.isFinite(amount) && (action === 'correct' ? isISODate(expires) : amount > 0 && amount <= full);
  const save = () => {
    // "All of it" must take the exact amount, not a rounded one.
    const grams = amount === full ? lot.grams : amount * unit.grams;
    if (action === 'correct') store.update((d) => correctLot(d, lot.id, { grams, expires }, today), 'Pantry corrected');
    else store.update((d) => takeFromLot(d, lot.id, grams, action, today), action === 'used' ? 'Marked as used' : 'Recorded as thrown away');
    onClose();
  };
  return (
    <Dialog
      title={food.name} onClose={onClose}
      footer={<><Button onClick={onClose}>Cancel</Button><Button kind="primary" disabled={!ready} onClick={save}>{action === 'used' ? 'Mark as used' : action === 'waste' ? 'Record as thrown away' : 'Save correction'}</Button></>}
    >
      <p className="note">{shelfAmount(food, lot.grams, data.settings.units)} in the {PLACE_NAME[lot.location].toLowerCase()}, since {shortDate(lot.acquired)}. Meals you mark as eaten take food from here on their own.</p>
      <Choice
        legend="What happened?" value={action} onChange={(a) => { setAction(a); setAmount(full); }}
        options={[{ value: 'used', label: 'Used it' }, { value: 'waste', label: 'Threw it away' }, { value: 'correct', label: 'Fix a mistake' }]}
      />
      <div className="fields">
        <NumberField live label={action === 'correct' ? 'Amount you really have' : 'How much?'} value={amount} min={0} max={action === 'correct' ? 100_000 : full} onChange={setAmount} />
        <SelectField label="Unit" value={unitId} options={choices.map((u) => ({ value: u.id, label: u.label }))} onChange={(id) => {
          setUnitId(id);
          setAmount(tidy(lot.grams / choices.find((u) => u.id === id)!.grams));
        }} />
        {action === 'correct' && <DateField label="Use by" value={expires} onChange={setExpires} />}
      </div>
      {places.length > 0 && lot.expires >= today && (
        <div className="row">
          {places.map((p) => (
            <Button key={p} small icon={p === 'freezer' ? 'freezer' : 'swap'} onClick={() => { store.update((d) => moveLot(d, catalog, lot.id, p, today), `Moved to the ${PLACE_NAME[p].toLowerCase()}`); onClose(); }}>
              Move to the {PLACE_NAME[p].toLowerCase()} (keeps until {shortDate(useBy(catalog, food.id, p, today))})
            </Button>
          ))}
        </div>
      )}
    </Dialog>
  );
}

function AddDialog({ onClose }: { onClose: () => void }) {
  const { data, today, catalog } = useApp();
  const [id, setId] = useState('');
  const food: Ingredient | undefined = catalog.ingredients.get(id);
  const choices = unitChoices(food, data.settings.units);
  const [unitId, setUnitId] = useState(choices[0]!.id);
  const unit = choices.find((u) => u.id === unitId) ?? choices[0]!;
  const [amount, setAmount] = useState(NaN);
  const [place, setPlace] = useState<Location>('pantry');
  const [expires, setExpires] = useState('');
  const [added, setAdded] = useState<string | null>(null);
  const ready = food && amount > 0 && isISODate(expires);
  const pick = (next: string) => {
    const f = catalog.ingredients.get(next);
    setId(next);
    if (!f) return;
    setPlace(f.home);
    setExpires(useBy(catalog, next, f.home, today));
    setUnitId(unitChoices(f, data.settings.units)[0]!.id);
    setAmount(NaN);
  };
  return (
    <Dialog
      title="Add food you have" onClose={onClose}
      footer={(
        <>
          <Button onClick={onClose}>Done</Button>
          <Button
            kind="primary" icon="plus" disabled={!ready}
            onClick={() => {
              store.update((d) => addOnHand(d, catalog, today, { ingredientId: id, grams: amount * unit.grams, location: place, expires }), 'Added to the pantry');
              setAdded(food!.name);
              pick('');
              setAmount(NaN);
            }}
          >Add</Button>
        </>
      )}
    >
      <p className="note">For food that was already in your kitchen. New groceries belong in a purchase, so their cost is counted.</p>
      {added && <Notice tone="good" live title={`${added} added`}>Add another, or choose Done.</Notice>}
      <FoodSelect label="Food" value={id} onChange={pick} />
      {food && (
        <div className="fields">
          <NumberField live label="Amount" value={amount} min={0.01} max={1000} onChange={setAmount} />
          <SelectField label="Unit" value={unit.id} options={choices.map((u) => ({ value: u.id, label: u.label }))} onChange={setUnitId} />
          <SelectField
            label="Where" value={place} options={PLACES.filter((p) => food.life[p] !== undefined).map((p) => ({ value: p, label: PLACE_NAME[p] }))}
            onChange={(p) => { setPlace(p); setExpires(useBy(catalog, id, p, today)); }}
          />
          <DateField label="Use by" hint="Filled in from storage guidance. Use the date on the package if you have it." value={expires} min={addDays(today, -1)} onChange={setExpires} />
        </div>
      )}
    </Dialog>
  );
}
