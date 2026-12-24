import { useState } from 'react';
import { bulkChecks, saleIdeas, type BulkCheck } from '../../domain/bulk.ts';
import { newId, setCostcoWeek, setSmallPack, toggleTick } from '../../domain/commands.ts';
import { addDays, daysBetween, shortDate, weekOf, weekRange } from '../../domain/dates.ts';
import type { ShoppingGroup, ShoppingItem, WeekProjection } from '../../domain/shopping.ts';
import type { StoreId } from '../../domain/types.ts';
import { store } from '../../storage/store.ts';
import { blankDraft, useApp, useRoute } from '../app-state.tsx';
import { STORE_NAME, count, money, percent, shelfAmount } from '../format.ts';
import { Button, Empty, Notice, Panel, PriceTag, Switch } from '../parts.tsx';

const GROUPS: { id: ShoppingGroup; title: string; note: string }[] = [
  { id: 'costco', title: 'Major Costco restock', note: 'Bulk buys that this household will finish while they are still good.' },
  { id: 'fresh', title: 'Weekly fresh foods', note: 'Short-lived foods for this week.' },
  { id: 'fillin', title: 'Walmart fill-ins', note: 'Staples and small amounts that are not worth buying in bulk right now.' },
];

const VERDICT: Record<BulkCheck['verdict'], string> = {
  buy: 'Buy in bulk', stocked: 'Enough at home', 'not-cheaper': 'Not cheaper in bulk', 'would-waste': 'Some would spoil', 'too-much': 'Too much to use in time',
  'no-room': 'No room to store it', 'small-saving': 'Saving too small',
};

export function ShoppingPage() {
  const { data, today, thisWeek, catalog, projection, openEntry } = useApp();
  const route = useRoute();
  const [copied, setCopied] = useState(false);
  const weeks = projection.weeks.filter((w) => w.hasPlan);
  const asked = route.params.get('week');
  const week = weeks.find((w) => w.weekStart === asked) ?? weeks[0];
  if (!week) {
    return (
      <Panel title="Nothing to buy yet">
        <Empty title="Shopping lists come from your meal plan" action={<a className="button primary" href="#/meals">Plan some meals</a>}>
          Once meals are planned, each week gets a list that already leaves out what you have at home.
        </Empty>
      </Panel>
    );
  }
  const now = week.index === 0;
  const ticked = new Set(data.ticked[week.weekStart] ?? []);
  const stores = (['costco', 'walmart', 'other'] as StoreId[]).filter((s) => week.items.some((i) => i.pack.store === s));
  const of = (s: StoreId) => week.items.filter((i) => i.pack.store === s);
  const total = (items: readonly ShoppingItem[]) => items.reduce((sum, i) => sum + i.cents, 0);
  const costcoDone = now && data.purchases.some((p) => p.store === 'costco' && weekOf(p.date, data.settings.weekStart) === thisWeek);

  const record = (s: StoreId) => {
    const mine = of(s).filter((i) => ticked.has(i.key));
    const items = mine.length ? mine : of(s);
    openEntry({
      title: `${STORE_NAME[s]} purchase`,
      draft: blankDraft(today, {
        store: s, source: 'list', taxCents: Math.round((total(items) * data.settings.groceryTaxPct) / 100),
        lines: items.map((i) => ({
          id: newId('line'), description: i.ingredient.name, ingredientId: i.ingredient.id, packageId: i.pack.id, quantity: i.count, grams: i.grams, cents: i.cents,
          category: i.ingredient.category, location: i.ingredient.home,
        })),
      }),
    });
  };

  const copy = async () => {
    const text = GROUPS.flatMap((g) => {
      const items = week.items.filter((i) => i.group === g.id);
      return items.length ? [`${g.title.toUpperCase()}`, ...items.map((i) => `[${ticked.has(i.key) ? 'x' : ' '}] ${i.count} x ${i.ingredient.name}, ${i.pack.label} (about ${money(i.cents)})`), ''] : [];
    });
    try {
      await navigator.clipboard.writeText([`Shopping for ${weekRange(week.weekStart)}, about ${money(week.totalCents)}`, '', ...text].join('\n'));
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      window.print();
    }
  };

  return (
    <>
      <nav className="weeks" aria-label="Shopping weeks">
        <ul>
          {weeks.map((w) => (
            <li key={w.weekStart}>
              <a href={`#/shopping?week=${w.weekStart}`} aria-current={w === week ? 'page' : undefined}>
                <strong>{w.index === 0 ? 'This week' : weekRange(w.weekStart)}</strong>
                <small>{w.items.length ? `${money(w.totalCents)}${w.items.some((i) => i.group === 'costco') ? ', Costco restock' : ''}` : 'All bought'}</small>
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <Panel
        title={now ? 'This week’s shopping' : `Shopping for ${weekRange(week.weekStart)}`}
        note="Prices are estimates until you enter what you paid. Food you already have is left off."
        action={week.items.length > 0 ? <div className="row"><Button small icon={copied ? 'check' : 'copy'} onClick={() => void copy()}>{copied ? 'Copied' : 'Copy list'}</Button><Button small icon="file" onClick={() => window.print()}>Print</Button></div> : undefined}
      >
        {week.items.length === 0 ? <Empty title="You have everything for this week">Your pantry covers every meal planned for these days.</Empty> : (
          <div className="trips">
            {stores.map((s) => {
              const items = of(s);
              const done = items.filter((i) => ticked.has(i.key));
              return (
                <div className="trip" key={s}>
                  <h3><i className={`swatch ${s}`} aria-hidden="true" />{STORE_NAME[s]}</h3>
                  <PriceTag cents={total(items)} note={count(items.length, 'item')} />
                  {now ? (
                    <Button kind={done.length ? 'primary' : 'plain'} onClick={() => record(s)}>
                      {done.length && done.length < items.length ? `Record ${count(done.length, 'ticked item')}` : 'Record this purchase'}
                    </Button>
                  ) : <p className="note">You can record it from {shortDate(week.weekStart)}.</p>}
                </div>
              );
            })}
            {week.taxCents > 0 && <p className="note">Plus about {money(week.taxCents)} tax, for {money(week.totalCents)} in all.</p>}
          </div>
        )}
        {data.settings.stores.costco && data.settings.stores.walmart && (
          costcoDone
            ? <p className="note">Your Costco trip for this week is recorded, so anything still missing is listed at Walmart.</p>
            : <Switch label="Costco trip this week" hint="Turn it off and bulk buys move to your next Costco week." checked={week.costcoTrip} onChange={(on) => store.update((d) => setCostcoWeek(d, week.weekStart, on), on ? 'Costco trip added' : 'Costco trip removed')} />
        )}
      </Panel>

      {projection.limitedByStorage.length > 0 && <Notice tone="info">Your storage is full on some days, so these are bought in smaller amounts: {projection.limitedByStorage.map((id) => catalog.ingredients.get(id)?.name.toLowerCase()).join('; ')}. You can change your storage space in <a href="#/settings?tab=storage">Settings</a>.</Notice>}
      {projection.limitedByWeeklyCap.length > 0 && <Notice tone="info">Flexible weeks are off, so bulk buys are held back to keep each week near your usual amount. This can cost more over four weeks. You can turn it on in <a href="#/settings">Settings</a>.</Notice>}

      {week.items.length > 0 && <p className="print-only"><strong>Shopping for {weekRange(week.weekStart)}</strong>, about {money(week.totalCents)}</p>}
      {GROUPS.map((g) => {
        const items = week.items.filter((i) => i.group === g.id);
        if (!items.length) return null;
        return (
          <Panel key={g.id} title={g.title} note={g.note} className={`list ${g.id}`} action={<strong className="sum">{money(total(items))}</strong>}>
            <ul className="shelf">{items.map((i) => <Row key={i.key} item={i} week={week} ticked={ticked.has(i.key)} />)}</ul>
          </Panel>
        );
      })}

      <Sales />
      <BulkTable />
    </>
  );
}

function Row({ item, week, ticked }: { item: ShoppingItem; week: WeekProjection; ticked: boolean }) {
  const { data, today, projection } = useApp();
  const { ingredient, pack } = item;
  const small = (data.smallPacks[week.weekStart] ?? []).includes(ingredient.id);
  const amount = (g: number) => shelfAmount(ingredient, g, data.settings.units);
  const keeps = daysBetween(today, item.expires);
  const left = item.grams - item.neededNow - item.neededLater;
  // Skip amounts too small to matter, such as "0.1 oz in later weeks" from a bunch of bananas.
  const uses = [[item.neededNow, 'this week'], [item.neededLater, 'in later weeks']] as const;
  const shown = uses.filter(([g]) => g > item.grams * 0.01).map(([g, when]) => `${amount(g)} ${when}`).join(' and ') || 'A little this week';
  const lastDay = addDays(projection.weeks.at(-1)!.weekStart, 6);
  return (
    <li className={ticked ? 'ticked' : ''}>
      <label>
        <input type="checkbox" checked={ticked} onChange={() => store.update((d) => toggleTick(d, week.weekStart, item.key))} />
        <span>
          <strong>{ingredient.name}</strong>
          <span className="pack">{item.count} × {pack.label}</span>
        </span>
      </label>
      <PriceTag cents={item.cents} note={item.count > 1 ? `${money(pack.cents)} each` : undefined} />
      <p className="note">
        {shown}.
        {left > item.grams * 0.08 && (item.expires > lastDay ? ` ${amount(left)} left for after this plan.` : ` Likely left over: ${amount(left)}.`)}
        {' '}Good until {shortDate(item.expires)}{keeps > 340 ? ` ${item.expires.slice(0, 4)}` : ''}{ingredient.home === 'freezer' ? ', frozen' : ''}.
        {pack.override ? ' Your price.' : ''}
        {(pack.bulk || small) && (
          <button type="button" className="link" onClick={() => store.update((d) => setSmallPack(d, week.weekStart, ingredient.id, !small), small ? 'Bulk size allowed' : 'Smaller package chosen')}>
            {small ? 'Allow the bulk size' : 'Choose a smaller package'}
          </button>
        )}
      </p>
    </li>
  );
}

function Sales() {
  const { data, catalog, projection } = useApp();
  const ideas = saleIdeas(data, catalog, projection);
  if (!ideas.length) return null;
  return (
    <Panel title="Optional: only if it is on sale" note="Not in any total. This site cannot see store sales, so these are prices to watch for on foods you use a lot and have room to keep.">
      <ul className="sales">
        {ideas.map((i) => (
          <li key={i.ingredient.id}>
            <PriceTag cents={i.targetCents} note="or less" />
            <div><strong>{i.ingredient.name}</strong><p className="note">{STORE_NAME[i.pack.store]}, {i.pack.label}. Usually about {money(i.pack.cents)}. Keeps until {shortDate(i.lastsUntil)}.</p></div>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function BulkTable() {
  const { data, catalog, projection } = useApp();
  const checks = bulkChecks(data, catalog, projection);
  if (!checks.length) return null;
  const why = (c: BulkCheck) => {
    const cheaper = `${percent(Math.abs(c.unitSaving))} ${c.unitSaving >= 0 ? 'cheaper' : 'dearer'} by weight`;
    const lasts = Number.isFinite(c.weeksOfFood) ? `about ${c.weeksOfFood < 1.5 ? 'a week' : `${Math.round(c.weeksOfFood)} weeks`} of food at your pace` : '';
    if (c.verdict === 'would-waste' || c.verdict === 'too-much') return `${cheaper}, but you would use only about ${percent(c.usedShare)} of it in time.`;
    if (c.verdict === 'stocked') return 'What you have already covers the plan.';
    if (c.verdict === 'not-cheaper') return `${cheaper}.`;
    if (c.verdict === 'no-room') return `${cheaper}, but it does not fit with everything else you are storing.`;
    if (c.verdict === 'small-saving') return `${cheaper}, but the saving on what you need is under a dollar or so.`;
    return `${cheaper}; ${lasts}.`;
  };
  return (
    <Panel title="Is bulk worth it?" note="A lower price per pound is never enough on its own. Each food is checked against how fast you eat it, how long it keeps, what you have, and your storage space.">
      <details className="as-table">
        <summary>See all {checks.length} checks</summary>
        <div className="scroll" tabIndex={0} role="region" aria-label="Bulk checks">
          <table className="checks">
            <thead><tr><th scope="col">Food</th><th scope="col">Bulk package</th><th scope="col">Decision</th><th scope="col">Why</th></tr></thead>
            <tbody>
              {checks.map((c) => (
                <tr key={c.ingredient.id}>
                  <th scope="row">{c.ingredient.name}</th>
                  <td>{c.bulk.label}<small>{STORE_NAME[c.bulk.store]}, {money(c.bulk.cents)}</small></td>
                  <td className={c.verdict === 'buy' ? 'yes' : ''}>{VERDICT[c.verdict]}</td>
                  <td>{why(c)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </Panel>
  );
}
