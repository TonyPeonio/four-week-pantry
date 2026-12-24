import { useState, type CSSProperties } from 'react';
import { dollars, type WeekMoney } from '../domain/budget.ts';
import { shortDate, weekRange } from '../domain/dates.ts';
import type { Settings, StoreId } from '../domain/types.ts';
import { STORE_NAME, money, percent } from './format.ts';

/** A round step that splits `max` into about `parts` pieces. */
function niceStep(max: number, parts: number): number {
  const raw = Math.max(1, max / parts);
  const power = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= raw)!;
}

const at = (share: number): CSSProperties => ({ left: `${Math.min(100, Math.max(0, share * 100))}%` });

/**
 * The rolling window drawn as a tape measure: four weeks laid end to end, this week's unbought list hatched, and the
 * target and limit marked on the same ruler. Next week the oldest piece drops off the left end.
 */
export function RollingTape({ weeks, settings }: { weeks: WeekMoney[]; settings: Settings }) {
  const past = weeks.filter((w) => w.index <= 0);
  const toBuy = past.at(-1)!.projectedCents;
  const total = past.reduce((sum, w) => sum + w.actualCents, 0) + toBuy;
  const { fourWeekTargetCents: target, fourWeekUpperCents: upper } = settings;
  const step = niceStep(Math.max(upper, total), 10);
  const max = Math.max(upper + step * 0.6, total * 1.03, step);
  const ticks = Array.from({ length: Math.floor(max / step) + 1 }, (_, i) => i * step);
  return (
    <div className="tape">
      <div className="tape-plot" aria-hidden="true">
        <div className="tape-mark limit" style={at(upper / max)}><span>{dollars(upper)} limit</span></div>
        {target < upper && <div className="tape-mark target" style={at(target / max)}><span>{dollars(target)} target</span></div>}
        <div className="tape-bar">
          {past.map((w, i) => w.actualCents > 0 && (
            <span key={w.weekStart} className={`week-${i}`} style={{ width: `${(w.actualCents / max) * 100}%` }} title={`${weekRange(w.weekStart)}: ${money(w.actualCents)}`} />
          ))}
          {toBuy > 0 && <span className="hatched" style={{ width: `${(toBuy / max) * 100}%` }} title={`Still to buy this week: about ${money(toBuy)}`} />}
        </div>
        <div className="tape-ruler">
          {ticks.map((t, i) => <i key={t} className={i % 2 ? '' : 'long'} style={at(t / max)}>{i % 2 ? '' : dollars(t)}</i>)}
        </div>
      </div>
      <ul className="tape-key">
        {past.map((w, i) => (
          <li key={w.weekStart}>
            <span className={`swatch week-${i}`} aria-hidden="true" />
            <span>{w.index === 0 ? 'This week so far' : weekRange(w.weekStart)}</span>
            <strong>{w.untracked ? 'Not tracked' : money(w.actualCents)}</strong>
          </li>
        ))}
        {toBuy > 0 && <li><span className="swatch hatched" aria-hidden="true" /><span>Still to buy (estimate)</span><strong>{money(toBuy)}</strong></li>}
      </ul>
    </div>
  );
}

const weekLabel = (w: WeekMoney) => (w.index === 0 ? 'This week' : shortDate(w.weekStart));

/** Three past weeks, this one and three ahead. Solid is spent, hatched is still an estimate. */
export function WeekColumns({ weeks, settings }: { weeks: WeekMoney[]; settings: Settings }) {
  const [open, setOpen] = useState<string | null>(null);
  const highest = Math.max(settings.weeklyMaxCents * 1.15, ...weeks.map((w) => w.totalCents));
  const step = niceStep(highest, 4);
  const max = Math.ceil(highest / step) * step;
  const lines = Array.from({ length: Math.round(max / step) + 1 }, (_, i) => i * step);
  const share = (cents: number) => `${(cents / max) * 100}%`;
  const { weeklyMinCents: low, weeklyMaxCents: high } = settings;
  return (
    <figure className="columns">
      <figcaption className="legend">
        <span><i className="swatch solid" />Spent</span>
        <span><i className="swatch hatched" />Still to buy (estimate)</span>
        <span><i className="swatch band" />Usual week, {dollars(low)}–{dollars(high)}</span>
      </figcaption>
      <div className="columns-plot">
        <div className="columns-grid" aria-hidden="true">
          {lines.map((l) => <i key={l} style={{ bottom: share(l) }}><b>{dollars(l)}</b></i>)}
          <em style={{ bottom: share(low), height: `max(2px, ${((high - low) / max) * 100}%)` }} />
        </div>
        <ol>
          {weeks.map((w, i) => {
            const empty = w.untracked ? 'not tracked' : w.index > 0 && !w.hasPlan ? 'no plan yet' : null;
            const label = `Week of ${weekRange(w.weekStart)}: ${empty ?? [w.actualCents || w.index <= 0 ? `${money(w.actualCents)} spent` : '', w.projectedCents ? `about ${money(w.projectedCents)} still to buy` : ''].filter(Boolean).join(', ')}`;
            return (
              <li key={w.weekStart} className={w.index === 0 ? 'now' : ''}>
                <a
                  href={`#/${w.index < 0 ? 'receipts' : `shopping?week=${w.weekStart}`}`} 
                  onMouseEnter={() => setOpen(w.weekStart)} onMouseLeave={() => setOpen(null)} onFocus={() => setOpen(w.weekStart)} onBlur={() => setOpen(null)}
                >
                  <span className="sr">{label}</span>
                  <span className="column-area" aria-hidden="true">
                    <span className="column-value" style={{ bottom: share(w.totalCents) }}>{empty ? '–' : dollars(w.totalCents)}</span>
                    {w.projectedCents > 0 && <span className="column hatched top" style={{ height: `calc(${share(w.projectedCents)} - ${w.actualCents ? 2 : 0}px)` }} />}
                    {w.actualCents > 0 && <span className={`column solid ${w.projectedCents ? '' : 'top'}`} style={{ height: share(w.actualCents) }} />}
                  </span>
                  <span className="column-label" aria-hidden="true">{weekLabel(w)}</span>
                </a>
                {open === w.weekStart && (
                  <div className={`tip ${i > weeks.length / 2 ? 'to-left' : ''}`} aria-hidden="true">
                    <strong>{weekRange(w.weekStart)}</strong>
                    {empty ? <span>{empty === 'not tracked' ? 'Before you started tracking' : 'No meals planned yet'}</span> : (
                      <dl>
                        {(w.actualCents > 0 || w.index <= 0) && <div><dt>Spent</dt><dd>{money(w.actualCents)}</dd></div>}
                        {w.projectedCents > 0 && <div><dt>Still to buy</dt><dd>{money(w.projectedCents)}</dd></div>}
                        {(['costco', 'walmart', 'other'] as StoreId[]).map((s) => {
                          const sum = w.byStore[s] + w.projectedByStore[s];
                          return sum > 0 && <div key={s}><dt><i className={`swatch ${s}`} />{STORE_NAME[s]}</dt><dd>{money(sum)}</dd></div>;
                        })}
                        <div><dt>Four weeks to here</dt><dd>{money(w.rollingCents)}</dd></div>
                      </dl>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      </div>
      <details className="as-table">
        <summary>Show these numbers as a table</summary>
        <div className="scroll" tabIndex={0} role="region" aria-label="Weekly spending table">
          <table>
            <thead><tr><th scope="col">Week</th><th scope="col">Spent</th><th scope="col">Still to buy</th><th scope="col">Total</th><th scope="col">Four weeks to here</th></tr></thead>
            <tbody>
              {weeks.map((w) => (
                <tr key={w.weekStart}>
                  <th scope="row">{weekRange(w.weekStart)}{w.index === 0 ? ' (now)' : ''}</th>
                  <td>{w.untracked ? 'Not tracked' : w.index > 0 ? '–' : money(w.actualCents)}</td>
                  <td>{w.index < 0 ? '–' : w.projectedCents || w.hasPlan ? money(w.projectedCents) : w.index > 0 ? 'No plan' : money(0)}</td>
                  <td>{money(w.totalCents)}</td><td>{money(w.rollingCents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

/** How spending splits between stores. */
export function StoreSplit({ byStore }: { byStore: Record<StoreId, number> }) {
  const stores = (['costco', 'walmart', 'other'] as StoreId[]).filter((s) => byStore[s] > 0 || s !== 'other');
  const total = stores.reduce((sum, s) => sum + byStore[s], 0);
  return (
    <div className="split">
      <div className="split-bar" aria-hidden="true">
        {total > 0 && stores.map((s) => byStore[s] > 0 && <span key={s} className={s} style={{ flexGrow: byStore[s] }} title={`${STORE_NAME[s]}: ${money(byStore[s])}`} />)}
      </div>
      <ul>
        {stores.map((s) => (
          <li key={s}><i className={`swatch ${s}`} aria-hidden="true" /><span>{STORE_NAME[s]}</span><strong>{money(byStore[s])}</strong><small>{total ? percent(byStore[s] / total) : '0%'}</small></li>
        ))}
      </ul>
    </div>
  );
}

export function Bars({ rows }: { rows: { label: string; cents: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.cents));
  const total = rows.reduce((sum, r) => sum + r.cents, 0) || 1;
  return (
    <ul className="bars">
      {rows.map((r) => (
        <li key={r.label} title={`${r.label}: ${money(r.cents)}, ${percent(r.cents / total)} of food spending`}>
          <span>{r.label}</span>
          <span className="bar-track" aria-hidden="true"><i style={{ width: `${(Math.max(0, r.cents) / max) * 100}%` }} /></span>
          <strong>{money(r.cents)}</strong>
        </li>
      ))}
    </ul>
  );
}
