import { useState } from 'react';
import { dollars, explainBudget, type BudgetStatus } from '../../domain/budget.ts';
import { longDay, shortDate } from '../../domain/dates.ts';
import { NUTRIENT_INFO } from '../../domain/nutrition.ts';
import { applyChange, type IdeaKind, type SavingIdea } from '../../domain/savings.ts';
import type { StoreId } from '../../domain/types.ts';
import { store } from '../../storage/store.ts';
import { go, useApp, useSavings } from '../app-state.tsx';
import { Bars, RollingTape, StoreSplit, WeekColumns } from '../charts.tsx';
import { CATEGORY_NAME, PLACE_NAME, STORE_NAME, count, money } from '../format.ts';
import { Button, Empty, Notice, Panel, PriceTag, type Tone } from '../parts.tsx';

const TONE: Record<BudgetStatus, Tone> = { within: 'good', stretch: 'warning', over: 'bad' };

export function BudgetPage() {
  const { data, today, thisWeek, catalog, projection, budget, plan, planning } = useApp();
  const { settings } = data;
  const { rolling, current, ahead, annual } = budget;
  const why = explainBudget(data, budget, projection, catalog, today);
  const hasPlan = projection.weeks.some((w) => w.hasPlan);
  const past = budget.weeks.filter((w) => w.index <= 0);
  const soon = data.lots.filter((l) => l.grams > 0 && l.expires >= today).sort((a, b) => (a.expires < b.expires ? -1 : 1)).slice(0, 4);
  const places = (['fridge', 'freezer', 'pantry'] as const).map((place) => ({
    place, cents: Math.round(data.lots.reduce((sum, l) => sum + (l.location === place && l.expires >= today ? l.grams * l.centsPerGram : 0), 0)),
  }));
  const sum = (key: 'actualCents' | 'eatenCents' | 'wasteCents') => past.reduce((t, w) => t + w[key], 0);
  const expiredCents = Math.round(data.lots.reduce((t, l) => t + (l.expires < today ? l.grams * l.centsPerGram : 0), 0));
  const next = budget.weeks.filter((w) => w.index >= 0 && w.index <= 3);

  return (
    <>
      <section className="hero" aria-labelledby="hero-title">
        <div className="hero-top">
          <div>
            <h2 id="hero-title">Spent in the last four weeks</h2>
            <p className="hero-number">{dollars(rolling.actualCents)}<small> of {dollars(settings.fourWeekTargetCents)}</small></p>
          </div>
          <dl className="facts">
            <div><dt>Weekly average</dt><dd>{dollars(rolling.averageCents)}</dd><dd className="note">{rolling.trackedWeeks < 4 ? `over ${count(rolling.trackedWeeks, 'tracked week')}` : `goal ${dollars(settings.weeklyMinCents)}–${dollars(settings.weeklyMaxCents)}`}</dd></div>
            <div><dt>{rolling.remainingCents >= 0 ? 'Left of your target' : 'Over your target'}</dt><dd>{dollars(Math.abs(rolling.remainingCents))}</dd><dd className="note">{rolling.remainingUpperCents >= 0 ? `${dollars(rolling.remainingUpperCents)} left to your limit` : `${dollars(-rolling.remainingUpperCents)} past your limit`}</dd></div>
            <div><dt>This week</dt><dd>{dollars(current.actualCents)}</dd><dd className="note">{current.projectedCents ? `about ${dollars(current.projectedCents)} still to buy` : hasPlan ? 'list complete' : 'no list yet'}</dd></div>
          </dl>
        </div>
        <RollingTape weeks={budget.weeks} settings={settings} />
        <p className="note">Always this week plus the three before it. It never resets with the month.</p>
      </section>

      <Notice tone={TONE[why.tone]} title={why.headline}>
        {why.reasons.length > 0 && <ul className="reasons">{why.reasons.map((r) => <li key={r}>{r}</li>)}</ul>}
      </Notice>

      {!hasPlan && (
        <Panel title="Start with a meal plan" note="The plan decides what to buy, so projections appear once you have one.">
          <div className="row">
            <Button kind="primary" icon="spark" busy={planning.busy} onClick={() => void plan(thisWeek, 28).then(() => go('meals'))}>Plan four weeks</Button>
            <Button busy={planning.busy} onClick={() => void plan(thisWeek, 7).then(() => go('meals'))}>Plan this week only</Button>
          </div>
        </Panel>
      )}

      <div className="two">
        <Panel title="Week by week" note="Three weeks back, this week, and three ahead. One high week is fine when the four-week total holds.">
          <WeekColumns weeks={budget.weeks.filter((w) => w.index <= 3)} settings={settings} />
        </Panel>
        <Panel title="Next four weeks" note={ahead.plannedWeeks < 4 ? `Only ${count(ahead.plannedWeeks, 'week')} of the next four ${ahead.plannedWeeks === 1 ? 'has' : 'have'} meals planned, so this is not the full cost.` : 'This week and the three after it.'}>
          <p className="big-figure">{dollars(ahead.totalCents)}<small> projected</small></p>
          <dl className="lines">
            <div><dt>Already spent this week</dt><dd>{money(ahead.actualCents)}</dd></div>
            <div><dt>Still to buy (estimate)</dt><dd>{money(ahead.projectedCents)}</dd></div>
            <div><dt>Compared with your target</dt><dd>{ahead.totalCents <= settings.fourWeekTargetCents ? `${money(settings.fourWeekTargetCents - ahead.totalCents)} under` : `${money(ahead.totalCents - settings.fourWeekTargetCents)} over`}</dd></div>
          </dl>
          <h3>The year at this pace</h3>
          <p>
            {dollars(annual.paceCents)} a year, {annual.status === 'within' ? 'inside' : annual.status} your {dollars(settings.annualMinCents)}–{dollars(settings.annualMaxCents)} range.
            {' '}Recorded so far in {today.slice(0, 4)}: {dollars(annual.yearToDateCents)}.
            {rolling.trackedWeeks < 4 && ' This will settle once four weeks are recorded.'}
          </p>
        </Panel>
      </div>

      <Savings tone={why.tone} hasPlan={hasPlan} />

      <Panel title="Checkout cost is not the same as food eaten" note="A bulk week costs more at the register, but much of that food is still in your kitchen.">
        <div className="scroll" tabIndex={0} role="region" aria-label="Spending compared with food eaten">
          <table className="flow">
            <thead>
              <tr><td /><th scope="col">Last four weeks<small>recorded</small></th><th scope="col">This week<small>recorded so far</small></th><th scope="col">Next four weeks<small>projected</small></th></tr>
            </thead>
            <tbody>
              <tr><th scope="row">Paid at checkout</th><td>{money(rolling.actualCents)}</td><td>{money(current.actualCents)}</td><td>{money(ahead.projectedCents)}</td></tr>
              <tr><th scope="row">Food eaten</th><td>{money(sum('eatenCents'))}</td><td>{money(current.eatenCents)}</td><td>{money(next.reduce((t, w) => t + w.projectedEatenCents, 0))}</td></tr>
              <tr><th scope="row">Thrown away</th><td>{money(sum('wasteCents'))}{expiredCents > 0 && <small>{money(expiredCents)} more is past its date</small>}</td><td>{money(current.wasteCents)}</td><td>{money(next.reduce((t, w) => t + w.projectedWasteCents, 0))}</td></tr>
              <tr><th scope="row">In your kitchen</th><td colSpan={2}>{money(budget.inventoryCents)} now</td><td>{hasPlan ? `${money(projection.endValueCents)} at the end` : '–'}</td></tr>
            </tbody>
          </table>
        </div>
      </Panel>

      <div className="two even">
        <Panel title="Costco and Walmart">
          <h3>Last four weeks, from your purchases</h3>
          {rolling.actualCents > 0 ? <StoreSplit byStore={budget.byStore} /> : <Empty title="No purchases yet">Record one from your shopping list or a receipt.</Empty>}
          {ahead.projectedCents > 0 && (
            <>
              <h3>Next four weeks, still to buy (estimate)</h3>
              <StoreSplit byStore={next.reduce((t, w) => ({ costco: t.costco + w.projectedByStore.costco, walmart: t.walmart + w.projectedByStore.walmart, other: t.other + w.projectedByStore.other }), { costco: 0, walmart: 0, other: 0 })} />
            </>
          )}
        </Panel>
        <Panel title="Spending by food" note="Last four weeks, from your purchases.">
          {budget.byCategory.length > 0 ? <Bars rows={budget.byCategory.map((c) => ({ label: CATEGORY_NAME[c.category], cents: c.cents }))} /> : <Empty title="Nothing to show yet">Categories appear after your first purchase.</Empty>}
        </Panel>
      </div>

      <div className="two even">
        <Panel title="Upcoming restocks" action={<a className="more" href="#/shopping">Shopping lists</a>}>
          {hasPlan ? (
            <ul className="restocks">
              {projection.weeks.filter((w) => w.hasPlan).slice(0, 4).map((w) => {
                const by = (s: StoreId) => w.items.filter((i) => i.pack.store === s).reduce((t, i) => t + i.cents, 0);
                const bulk = w.items.filter((i) => i.pack.bulk).sort((a, b) => b.cents - a.cents).slice(0, 3).map((i) => i.ingredient.name.split(',')[0]!.toLowerCase());
                return (
                  <li key={w.weekStart}>
                    <a href={`#/shopping?week=${w.weekStart}`}>
                      <strong>{w.index === 0 ? 'Today' : `${longDay(w.weekStart)}, ${shortDate(w.weekStart)}`}</strong>
                      <span>
                        {!w.items.length ? 'Nothing left to buy' : (['costco', 'walmart', 'other'] as StoreId[]).filter((s) => by(s)).map((s) => `${STORE_NAME[s]} ${dollars(by(s))}`).join(', ')}
                        {bulk.length > 0 && <small>Stocking up on {bulk.join(', ')}</small>}
                      </span>
                    </a>
                    {w.totalCents > 0 && <PriceTag cents={w.totalCents} />}
                  </li>
                );
              })}
            </ul>
          ) : <Empty title="No trips planned">Plan some meals to see what you will need and when.</Empty>}
        </Panel>
        <Panel title="In your kitchen now" action={<a className="more" href="#/pantry">Pantry</a>}>
          <p className="big-figure">{money(budget.inventoryCents)}<small> of food on hand</small></p>
          <dl className="lines">{places.map((p) => <div key={p.place}><dt>{PLACE_NAME[p.place]}</dt><dd>{money(p.cents)}</dd></div>)}</dl>
          {soon.length > 0 && (
            <>
              <h3>Use first</h3>
              <ul className="names">{soon.map((l) => <li key={l.id}>{catalog.ingredients.get(l.ingredientId)?.name}, by {shortDate(l.expires)}</li>)}</ul>
            </>
          )}
        </Panel>
      </div>
    </>
  );
}

const KIND: Record<IdeaKind, string> = {
  protein: 'Lower-cost protein', stock: 'Use what you have', frozen: 'Frozen for fresh', reuse: 'Reuse ingredients', smaller: 'Smaller package',
  batch: 'Fewer cooking sessions', meal: 'Lower-cost meal',
};

const change = (n: SavingIdea['nutrition'][number]) => {
  const info = NUTRIENT_INFO[n.key];
  const value = Number(Math.abs(n.change).toFixed(info.digits));
  const name = info.label.startsWith('Vitamin') ? info.label.replace('V', 'v') : info.label.toLowerCase();
  return value === 0 ? `same ${name}` : `${n.change > 0 ? '+' : '−'}${value.toLocaleString('en-US')} ${n.key === 'kcal' ? '' : `${info.unit} `}${name}`;
};

function Savings({ tone, hasPlan }: { tone: BudgetStatus; hasPlan: boolean }) {
  const [asked, setAsked] = useState(false);
  const wanted = hasPlan && (asked || tone !== 'within');
  const { ideas, busy } = useSavings(wanted);
  if (!hasPlan) return null;
  return (
    <Panel
      title="Ways to spend less"
      note="Each idea is tested on your real plan. Savings are the change in projected four-week cost, and anything that would leave someone short on an essential nutrient is left out."
      action={!wanted ? <Button icon="spark" onClick={() => setAsked(true)}>Look for savings</Button> : undefined}
    >
      {wanted && !ideas && <p className="working" role="status"><span className="spinner" aria-hidden="true" />Trying swaps on your plan…</p>}
      {wanted && ideas?.length === 0 && !busy && <Empty title="No worthwhile savings found">Your plan is already lean. Economy mode, or a new plan, may still find a cheaper mix.</Empty>}
      {wanted && ideas && ideas.length > 0 && (
        <ul className={`ideas ${busy ? 'stale' : ''}`} aria-busy={busy}>
          {ideas.map((idea) => (
            <li key={idea.id}>
              <PriceTag cents={idea.savingCents} note="saved" />
              <div>
                <span className="kind">{KIND[idea.kind]}</span>
                <strong>{idea.title}</strong>
                <p>{idea.detail}</p>
                <p className="note">{idea.nutrition.length ? `Per person${idea.change.type === 'frozen' ? ', in each of those meals' : ', in that meal'}: ${idea.nutrition.map(change).join(', ')}.` : 'Same food, same nutrition.'}{idea.minutesSaved > 0 ? ` Saves ${idea.minutesSaved} minutes of cooking.` : ''}</p>
              </div>
              <Button small disabled={busy} onClick={() => store.update((d) => applyChange(d, idea.change), `Saved about ${money(idea.savingCents)}`)}>Make this change</Button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
