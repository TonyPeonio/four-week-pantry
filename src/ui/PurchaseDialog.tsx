import { useEffect, useRef, useState } from 'react';
import { receiptTotal } from '../domain/budget.ts';
import { confirmPurchase, draftProblems, newId, type Draft, type Duplicate } from '../domain/commands.ts';
import { fullDate } from '../domain/dates.ts';
import type { Location, PurchaseLine, StoreId } from '../domain/types.ts';
import { store } from '../storage/store.ts';
import { useApp, type PurchaseEntry } from './app-state.tsx';
import { FoodSelect } from './FoodSelect.tsx';
import { PLACE_NAME, STORE_NAME, money, tidy, unitChoices, unitFor } from './format.ts';
import { Button, DateField, Dialog, IconButton, MoneyField, Notice, NumberField, SelectField, TextField } from './parts.tsx';

const DUPLICATE_TEXT: Record<Duplicate['kind'], string> = {
  photo: 'This photo has already been recorded.',
  number: 'A receipt with this number has already been recorded.',
  identical: 'A purchase with exactly these items, prices and date is already recorded.',
  similar: 'A purchase from the same store, on the same day, for the same total is already recorded.',
};

const emptyLine = (): PurchaseLine => ({
  id: newId('line'), description: '', ingredientId: null, packageId: null, quantity: 1, grams: 0, cents: NaN, category: 'other', location: 'pantry',
});

/** Checks and confirms a purchase, whichever way it was entered. */
export function PurchaseDialog({ entry, onClose }: { entry: PurchaseEntry; onClose: () => void }) {
  const { today, catalog } = useApp();
  const [draft, setDraft] = useState<Draft>(() => (entry.draft.lines.length ? entry.draft : { ...entry.draft, lines: [emptyLine()] }));
  const [problems, setProblems] = useState<string[]>([]);
  const [duplicate, setDuplicate] = useState<Duplicate | null>(null);
  const [checked, setChecked] = useState(false);
  const alerts = useRef<HTMLDivElement>(null);
  const read = draft.source === 'photo' || draft.source === 'receipt';
  const total = receiptTotal(draft);
  const gap = entry.printedTotalCents != null && Number.isFinite(total) ? total - entry.printedTotalCents : 0;

  useEffect(() => {
    if (problems.length || duplicate) alerts.current?.scrollIntoView({ block: 'nearest' });
  }, [problems, duplicate]);

  const change = (patch: Partial<Draft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setProblems([]);
    setDuplicate(null);
  };
  const setLine = (id: string, patch: Partial<PurchaseLine>) => change({ lines: draft.lines.map((l) => (l.id === id ? { ...l, ...patch } : l)) });

  const confirm = (separate = false) => {
    const found = draftProblems(draft, today);
    if (found.length) return setProblems(found);
    const now = new Date().toISOString();
    const options = { separate, ...(entry.replacing ? { replacing: entry.replacing } : {}) };
    const result = confirmPurchase(store.get().data, catalog, draft, today, now, options);
    if (!result.ok) {
      if (result.reason === 'duplicate') setDuplicate(result.duplicate);
      else setProblems(result.problems);
      return;
    }
    // Run again on the latest data, so a change from another tab is never lost.
    store.update((d) => {
      const latest = confirmPurchase(d, catalog, draft, today, now, options);
      return latest.ok ? latest.data : d;
    }, entry.replacing ? 'Purchase corrected' : `${money(total)} recorded`);
    onClose();
  };

  return (
    <Dialog
      title={entry.title} wide onClose={onClose}
      footer={(
        <>
          <p className="foot-total"><span>Total</span><strong>{Number.isFinite(total) ? money(total) : '–'}</strong></p>
          <Button onClick={onClose}>Cancel</Button>
          <Button kind="primary" icon="check" disabled={read && !entry.replacing && !checked} onClick={() => confirm()}>{entry.replacing ? 'Save correction' : 'Confirm purchase'}</Button>
        </>
      )}
    >
      {read && !entry.replacing && <Notice tone="info" title="This is a first guess">Compare every item, quantity and price with your receipt. Nothing has been saved yet.</Notice>}
      <div className="fields">
        <SelectField<StoreId> label="Store" value={draft.store} options={(['costco', 'walmart', 'other'] as const).map((s) => ({ value: s, label: STORE_NAME[s] }))} onChange={(s) => change({ store: s })} />
        <DateField label="Date" value={draft.date} max={today} onChange={(date) => change({ date })} />
        <TextField label="Receipt number (optional)" hint="Helps catch the same receipt twice." value={draft.receiptNumber} max={80} onChange={(receiptNumber) => change({ receiptNumber })} />
      </div>
      <h3>Items</h3>
      <ol className="line-items">
        {draft.lines.map((l, i) => (
          <Line
            key={l.id} line={l} index={i} store={draft.store} onChange={(patch) => setLine(l.id, patch)}
            onRemove={draft.lines.length > 1 ? () => change({ lines: draft.lines.filter((x) => x.id !== l.id) }) : undefined}
          />
        ))}
      </ol>
      <Button icon="plus" onClick={() => change({ lines: [...draft.lines, emptyLine()] })}>Add an item</Button>
      <div className="fields totals">
        <MoneyField live label="Tax" value={draft.taxCents} empty={0} placeholder="0.00" onChange={(taxCents) => change({ taxCents })} />
        <MoneyField live label="Discounts and coupons" value={draft.discountCents} empty={0} placeholder="0.00" onChange={(discountCents) => change({ discountCents })} />
      </div>
      {entry.printedTotalCents != null && (gap === 0
        ? <Notice tone="good">The items add up to the total printed on the receipt, {money(entry.printedTotalCents)}.</Notice>
        : <Notice tone="warning" title={`The receipt says ${money(entry.printedTotalCents)}, but these items come to ${Number.isFinite(total) ? money(total) : 'an unknown total'}`}>{gap < 0 ? 'An item may be missing or a price too low.' : 'An item may be listed twice or a price too high.'}</Notice>)}
      <div ref={alerts}>
        {problems.length > 0 && <Notice tone="bad" live title="A few things to fix first"><ul className="reasons">{problems.map((p) => <li key={p}>{p}</li>)}</ul></Notice>}
        {duplicate && (
          <Notice
            tone="warning" live title={DUPLICATE_TEXT[duplicate.kind]}
            action={!duplicate.certain ? <Button small onClick={() => confirm(true)}>It was a separate purchase</Button> : undefined}
          >
            {STORE_NAME[duplicate.purchase.store]}, {fullDate(duplicate.purchase.date)}, {money(receiptTotal(duplicate.purchase))}. Nothing was added to your spending or pantry.
          </Notice>
        )}
      </div>
      {read && !entry.replacing && (
        <label className="check"><input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} /><span>I checked the items, quantities and prices</span></label>
      )}
    </Dialog>
  );
}

const NONFOOD = 'nonfood';

function Line({ line, index, store: storeId, onChange, onRemove }: {
  line: PurchaseLine; index: number; store: StoreId; onChange: (patch: Partial<PurchaseLine>) => void; onRemove?: (() => void) | undefined;
}) {
  const { data, catalog } = useApp();
  const food = line.ingredientId ? catalog.ingredients.get(line.ingredientId) : undefined;
  const packs = food ? (catalog.packsOf.get(food.id) ?? []).filter((p) => p.store === storeId || p.id === line.packageId) : [];
  const choices = unitChoices(food, data.settings.units);
  const [unitId, setUnitId] = useState(() => (line.grams > 0 ? unitFor(choices, line.grams) : choices[0]!.id));
  const unit = choices.find((u) => u.id === unitId) ?? choices[0]!;
  const pack = line.packageId ? catalog.packages.get(line.packageId) : undefined;
  const typedPrice = useRef(Number.isFinite(line.cents));

  const pickPack = (id: string, foodId = line.ingredientId) => {
    const next = catalog.packages.get(id);
    if (!next) return onChange({ packageId: null });
    const quantity = line.quantity > 0 ? line.quantity : 1;
    onChange({
      ingredientId: foodId, packageId: next.id, grams: next.grams * quantity, ...(typedPrice.current ? {} : { cents: Math.round(next.cents * quantity) }),
    });
  };
  const pickFood = (id: string) => {
    if (id === '' || id === NONFOOD) return onChange({ ingredientId: null, packageId: null, grams: 0, category: id === NONFOOD ? 'nonfood' : 'other' });
    const next = catalog.ingredients.get(id)!;
    const old = food?.name;
    const first = (catalog.packsOf.get(id) ?? []).find((p) => p.store === storeId);
    const units = unitChoices(next, data.settings.units);
    setUnitId(first ? unitFor(units, first.grams) : units[0]!.id);
    const quantity = line.quantity > 0 ? line.quantity : 1;
    onChange({
      ingredientId: id, category: next.category, location: next.home, packageId: first?.id ?? null, grams: first ? first.grams * quantity : NaN,
      ...(line.description.trim() === '' || line.description === old ? { description: next.name } : {}),
      ...(typedPrice.current || !first ? {} : { cents: Math.round(first.cents * quantity) }),
    });
  };

  return (
    <li>
      <div className="line-head">
        <TextField label={`Item ${index + 1}`} value={line.description} max={200} placeholder="As printed on the receipt" onChange={(description) => onChange({ description })} />
        {onRemove && <IconButton icon="trash" label={`Remove item ${index + 1}`} onClick={onRemove} />}
      </div>
      <div className="fields">
        <FoodSelect label="Food" value={food?.id ?? (line.category === 'nonfood' ? NONFOOD : '')} onChange={pickFood}>
          <option value="">Other food, not tracked in the pantry</option>
          <option value={NONFOOD}>Household supplies, not groceries</option>
        </FoodSelect>
        {food && (
          <SelectField label="Package" value={line.packageId ?? ''} onChange={pickPack}>
            {packs.map((p) => <option key={p.id} value={p.id}>{p.label} ({money(p.cents)})</option>)}
            <option value="">Another size</option>
          </SelectField>
        )}
        <NumberField live label="Quantity" value={line.quantity} min={0.01} max={1000} onChange={(quantity) => onChange({
          quantity,
          ...(pack && quantity > 0 ? { grams: pack.grams * quantity, ...(typedPrice.current ? {} : { cents: Math.round(pack.cents * quantity) }) } : {}),
        })} />
        <MoneyField live label="Price paid" hint={line.quantity > 1 ? 'For all of them together' : undefined} value={line.cents} onChange={(cents) => { typedPrice.current = true; onChange({ cents }); }} />
        {food && (
          <div className="pair">
            <NumberField live label="Total size" value={line.grams > 0 ? tidy(line.grams / unit.grams) : NaN} min={0.001} max={100_000} onChange={(n) => onChange({ grams: n * unit.grams })} />
            <SelectField label="Unit" value={unit.id} options={choices.map((u) => ({ value: u.id, label: u.label }))} onChange={setUnitId} />
          </div>
        )}
        {food && (
          <SelectField<Location> label="Goes in the" value={line.location} options={(['pantry', 'fridge', 'freezer'] as const).filter((p) => food.life[p] !== undefined).map((p) => ({ value: p, label: PLACE_NAME[p] }))} onChange={(location) => onChange({ location })} />
        )}
      </div>
    </li>
  );
}
