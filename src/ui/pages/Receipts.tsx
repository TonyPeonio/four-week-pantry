import { useRef, useState } from 'react';
import { groceryTotal, receiptTotal } from '../../domain/budget.ts';
import { deletePurchase, newId } from '../../domain/commands.ts';
import { fullDate, longDay, weekOf, weekRange } from '../../domain/dates.ts';
import { parseReceipt } from '../../domain/receipts.ts';
import type { Purchase, PurchaseSource } from '../../domain/types.ts';
import { store } from '../../storage/store.ts';
import { blankDraft, useApp, type PurchaseEntry } from '../app-state.tsx';
import { SOURCE_NAME, STORE_NAME, count, money, shelfAmount } from '../format.ts';
import { PhotoError, photoHash, readPhoto } from '../ocr.ts';
import { Button, Confirm, Dialog, Empty, Notice, Panel, PriceTag } from '../parts.tsx';

export function ReceiptsPage() {
  const { data, today, catalog, openEntry } = useApp();
  const [pasting, setPasting] = useState(false);
  const [deleting, setDeleting] = useState<Purchase | null>(null);
  const [reading, setReading] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [shown, setShown] = useState(20);
  const picker = useRef<HTMLInputElement>(null);

  const purchases = [...data.purchases].sort((a, b) => (a.date > b.date ? -1 : a.date < b.date ? 1 : a.confirmedAt > b.confirmedAt ? -1 : 1));

  /** Turns receipt text into a draft. Nothing is saved until the household checks and confirms it. */
  const fromText = (text: string, source: PurchaseSource, hash = ''): PurchaseEntry | null => {
    const parsed = parseReceipt(text, catalog);
    if (!parsed.lines.length) return null;
    const storeId = parsed.store ?? 'walmart';
    return {
      title: 'Check this receipt', printedTotalCents: parsed.printedTotalCents,
      draft: blankDraft(parsed.date && parsed.date <= today ? parsed.date : today, {
        store: storeId, source, receiptNumber: parsed.receiptNumber, photoHash: hash, taxCents: parsed.taxCents, discountCents: parsed.discountCents,
        lines: parsed.lines.map((l) => {
          const food = l.ingredientId ? catalog.ingredients.get(l.ingredientId) : undefined;
          return {
            id: newId('line'), description: l.text.slice(0, 200), ingredientId: food?.id ?? null, packageId: l.packageId, quantity: l.quantity, grams: food ? l.grams || NaN : 0,
            cents: l.cents, category: food?.category ?? (l.nonfood ? 'nonfood' : 'other'), location: food?.home ?? 'pantry',
          };
        }),
      }),
    };
  };

  const scan = async (file: File) => {
    setProblem(null);
    setReading(0);
    try {
      const hash = await photoHash(file);
      const before = store.get().data.purchases.find((p) => p.photoHash === hash);
      if (before) throw new PhotoError(`This photo is already recorded: ${STORE_NAME[before.store]}, ${fullDate(before.date)}, ${money(receiptTotal(before))}. Nothing was added.`);
      const entry = fromText(await readPhoto(file, setReading), 'photo', hash);
      if (!entry) throw new PhotoError('No items with prices could be read in this photo. Try again in bright light with the receipt flat, or type the items in.');
      openEntry(entry);
    } catch (error) {
      setProblem(error instanceof PhotoError ? error.message : 'The photo could not be read. Nothing was added.');
    } finally {
      setReading(null);
      if (picker.current) picker.current.value = '';
    }
  };

  return (
    <>
      <Panel title="Add a purchase" note="Your spending and pantry change only after you check the items and confirm.">
        <div className="ways">
          <button type="button" onClick={() => openEntry({ title: 'New purchase', draft: blankDraft(today) })}><strong>Type it in</strong><span>Add items and what you paid</span></button>
          <button type="button" onClick={() => setPasting(true)}><strong>Paste receipt text</strong><span>From an email or store app</span></button>
          <button type="button" disabled={reading !== null} onClick={() => picker.current?.click()}><strong>Read a photo</strong><span>Read on this device, never uploaded</span></button>
          <input ref={picker} className="sr" type="file" accept="image/*" aria-label="Receipt photo" tabIndex={-1} onChange={(e) => { const f = e.target.files?.[0]; if (f) void scan(f); }} />
        </div>
        {reading !== null && <div className="working" role="status"><span className="spinner" aria-hidden="true" />Reading the photo, {Math.round(reading * 100)}%. The first photo takes longer, because the reader has to load.</div>}
        {problem && <Notice tone="warning" live>{problem}</Notice>}
        <p className="note">Bought from your shopping list? It is quicker to tick items off and record the purchase from <a href="#/shopping">Shopping</a>.</p>
      </Panel>

      <Panel title="Purchases" note={purchases.length ? `${count(purchases.length, 'purchase')} recorded` : undefined}>
        {!purchases.length && <Empty title="No purchases yet">Your actual spending is built only from what you record here.</Empty>}
        <ul className="purchases">
          {purchases.slice(0, shown).map((p) => (
            <li key={p.id}>
              <details>
                <summary>
                  <i className={`swatch ${p.store}`} aria-hidden="true" />
                  <span><strong>{STORE_NAME[p.store]}</strong><small>{longDay(p.date)}, {fullDate(p.date)}. {count(p.lines.length, 'item')}</small></span>
                  <PriceTag cents={receiptTotal(p)} />
                </summary>
                <div className="purchase">
                  <table>
                    <thead><tr><th scope="col">Item</th><th scope="col">Amount</th><th scope="col">Paid</th></tr></thead>
                    <tbody>
                      {p.lines.map((l) => {
                        const food = l.ingredientId ? catalog.ingredients.get(l.ingredientId) : undefined;
                        return <tr key={l.id}><th scope="row">{l.description}{food && food.name !== l.description && <small>{food.name}</small>}</th><td>{food ? shelfAmount(food, l.grams, data.settings.units) : `${l.quantity} ×`}</td><td>{money(l.cents)}</td></tr>;
                      })}
                      {p.taxCents > 0 && <tr><th scope="row">Tax</th><td /><td>{money(p.taxCents)}</td></tr>}
                      {p.discountCents > 0 && <tr><th scope="row">Discounts</th><td /><td>−{money(p.discountCents)}</td></tr>}
                    </tbody>
                  </table>
                  <p className="note">
                    {SOURCE_NAME[p.source]}. Counts toward the week of {weekRange(weekOf(p.date, data.settings.weekStart))}.
                    {groceryTotal(p) !== receiptTotal(p) && ` Household supplies are left out of the grocery budget, so ${money(groceryTotal(p))} is counted.`}
                    {p.receiptNumber && ` Receipt ${p.receiptNumber}.`}
                  </p>
                  <div className="row">
                    <Button small icon="edit" onClick={() => { const { fingerprint: _f, confirmedAt: _c, ...draft } = p; openEntry({ title: 'Correct this purchase', draft, replacing: p.id }); }}>Correct</Button>
                    <Button small kind="quiet" icon="trash" onClick={() => setDeleting(p)}>Delete</Button>
                  </div>
                </div>
              </details>
            </li>
          ))}
        </ul>
        {purchases.length > shown && <Button onClick={() => setShown(shown + 40)}>Show older purchases</Button>}
      </Panel>

      {pasting && <PasteDialog onClose={() => setPasting(false)} onText={(text) => {
        const entry = fromText(text, 'receipt');
        if (entry) {
          setPasting(false);
          openEntry(entry);
        }
        return Boolean(entry);
      }} />}
      {deleting && (
        <Confirm title="Delete this purchase?" action="Delete purchase" danger onClose={() => setDeleting(null)} onConfirm={() => store.update((d) => deletePurchase(d, deleting.id), 'Purchase deleted')}>
          <p>{STORE_NAME[deleting.store]}, {fullDate(deleting.date)}, {money(receiptTotal(deleting))}.</p>
          <p>Its spending and whatever is left of its food will be removed. Meals you marked as eaten stay in your records.</p>
        </Confirm>
      )}
    </>
  );
}

function PasteDialog({ onClose, onText }: { onClose: () => void; onText: (text: string) => boolean }) {
  const [text, setText] = useState('');
  const [failed, setFailed] = useState(false);
  return (
    <Dialog title="Paste receipt text" onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button kind="primary" disabled={!text.trim()} onClick={() => setFailed(!onText(text))}>Read the text</Button></>}>
      <p>Copy the item lines with their prices, one item per line. You will check everything before it is saved.</p>
      <div className="field">
        <label htmlFor="receipt-text">Receipt text</label>
        <textarea id="receipt-text" rows={10} maxLength={60_000} value={text} placeholder={'Walmart 12/19/2026\nGV WHITE RICE 5LB   3.37\nBANANAS   1.65'} onChange={(e) => { setText(e.target.value); setFailed(false); }} />
      </div>
      {failed && <Notice tone="warning" live>No lines with a name and a price were found. Each item needs its price on the same line, such as “Bananas 1.65”.</Notice>}
    </Dialog>
  );
}
