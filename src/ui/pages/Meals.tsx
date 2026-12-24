import { useState } from 'react';
import { dollars } from '../../domain/budget.ts';
import { clearDays, logMeal, setMeal, updateSettings } from '../../domain/commands.ts';
import { addDays, daysBetween, isISODate, longDay, shortDate, weekOf, weekRange } from '../../domain/dates.ts';
import { ESSENTIAL, N, NUTRIENT_INFO, targetsFor } from '../../domain/nutrition.ts';
import { mealKey } from '../../domain/shopping.ts';
import { SLOTS, type NutrientKey, type Slot } from '../../domain/types.ts';
import { nutritionFor } from '../../domain/weekNutrition.ts';
import { store } from '../../storage/store.ts';
import { go, useApp, useRoute } from '../app-state.tsx';
import { MODES, MODE_INFO, SLOT_NAME, count, minutes, percent } from '../format.ts';
import { MealDialog } from '../MealDialog.tsx';
import { Button, Choice, Confirm, Icon, IconButton, Notice, Panel } from '../parts.tsx';

const LOOK_BACK_DAYS = 14;

export function MealsPage() {
  const { data, today, thisWeek, catalog, budget, planning, plan } = useApp();
  const route = useRoute();
  const asked = route.params.get('week');
  const week = isISODate(asked) ? weekOf(asked, data.settings.weekStart) : thisWeek;
  const index = Math.round(daysBetween(thisWeek, week) / 7);
  const [open, setOpen] = useState<{ date: string; slot: Slot } | null>(null);
  const [clearing, setClearing] = useState(false);

  const logs = new Map(data.foodLogs.map((l) => [mealKey(l.date, l.slot), l]));
  const dates = Array.from({ length: 7 }, (_, d) => addDays(week, d));
  const openAhead = dates.some((d) => d >= today && SLOTS.some((s) => !data.days[d]?.[s]));
  const hasMeals = dates.some((d) => data.days[d]);
  const money = budget.weeks.find((w) => w.weekStart === week);
  const nutrition = nutritionFor(data, catalog, week, 7);
  const anyPlan = Object.keys(data.days).some((d) => d >= today);

  const unmarked: { date: string; slot: Slot }[] = [];
  for (let back = 1; back <= LOOK_BACK_DAYS; back++) {
    const date = addDays(today, -back);
    for (const slot of SLOTS) {
      const meal = data.days[date]?.[slot];
      if (meal?.recipeId && meal.status === 'planned' && !logs.has(mealKey(date, slot))) unmarked.push({ date, slot });
    }
  }

  return (
    <>
      <Panel
        title="Make a plan"
        note="Fills breakfast, lunch, dinner and snacks for everyone. Locked, eaten and past meals are never changed."
      >
        <Choice
          legend="How should it choose?" value={data.settings.mode} options={MODES.map((m) => ({ value: m, label: MODE_INFO[m].name }))}
          onChange={(mode) => store.update((d) => updateSettings(d, { mode }))}
        />
        <p className="note">{MODE_INFO[data.settings.mode].blurb}</p>
        <div className="row">
          <Button kind="primary" icon="spark" busy={planning.busy} onClick={() => void plan(thisWeek, 28)}>{anyPlan ? 'New four-week plan' : 'Plan four weeks'}</Button>
          {index >= 0 && (
            <Button icon="swap" busy={planning.busy} onClick={() => void plan(week, 7)}>
              {hasMeals ? 'Redo' : 'Plan'} only {index === 0 ? 'this week' : weekRange(week)}
            </Button>
          )}
        </div>
        {planning.busy && <p className="working" role="status">Comparing thousands of combinations. This takes a few seconds.</p>}
        {planning.note && <Notice tone={planning.failed ? 'bad' : 'warning'} live>{planning.note}</Notice>}
      </Panel>

      {unmarked.length > 0 && (
        <Notice
          tone="info" title={`${count(unmarked.length, 'earlier meal')} not marked yet`}
          action={(
            <div className="row">
              <Button
                small icon="check"
                onClick={() => store.update((d) => [...unmarked].reverse().reduce((x, u) => logMeal(x, catalog, u.date, u.slot, today, new Date().toISOString()), d), 'Marked as eaten')}
              >We ate them</Button>
              <Button small onClick={() => store.update((d) => unmarked.reduce((x, u) => setMeal(x, u.date, u.slot, { status: 'out' }), d), 'Marked as skipped')}>We skipped them</Button>
            </div>
          )}
        >
          Marking meals keeps your pantry right, so the next shopping list is right too. Open a meal to mark it on its own.
        </Notice>
      )}

      <nav className="weeks" aria-label="Weeks">
        <IconButton icon="left" label="Earlier week" onClick={() => go(`meals?week=${addDays(week, -7)}`)} />
        <ul>
          {(index < 0 ? [index, index + 1, index + 2, index + 3] : index <= 3 ? [0, 1, 2, 3] : [index - 3, index - 2, index - 1, index]).map((i) => {
            const start = addDays(thisWeek, i * 7);
            const m = budget.weeks.find((w) => w.weekStart === start);
            return (
              <li key={start}>
                <a href={`#/meals?week=${start}`} aria-current={start === week ? 'page' : undefined}>
                  <strong>{i === 0 ? 'This week' : weekRange(start)}</strong>
                  <small>{m?.projectedCents ? `${dollars(m.projectedCents)} to buy` : m && (m.actualCents || m.hasPlan) ? `${dollars(m.actualCents)} spent` : i < 0 ? 'Past' : 'No plan'}</small>
                </a>
              </li>
            );
          })}
        </ul>
        <IconButton icon="right" label="Later week" onClick={() => go(`meals?week=${addDays(week, 7)}`)} disabled={index >= 5} />
      </nav>

      <Panel
        title={index === 0 ? 'This week’s meals' : `Meals for ${weekRange(week)}`}
        note={money && index >= 0 && hasMeals ? `${money.projectedCents ? `About ${dollars(money.projectedCents)} still to buy.` : 'Nothing left to buy.'} The food in these meals is worth about ${dollars(money.projectedEatenCents + money.eatenCents)}.` : undefined}
        action={hasMeals && index >= 0 ? <Button small kind="quiet" icon="trash" onClick={() => setClearing(true)}>Clear week</Button> : undefined}
      >
        {!hasMeals && index >= 0 && <p className="note">Nothing planned yet. Use the buttons above, or pick single meals below.</p>}
        <ol className="days">
          {dates.map((date) => (
            <li key={date} className={`day ${date === today ? 'today' : ''} ${date < today ? 'past' : ''}`}>
              <h3>{longDay(date)}<small>{shortDate(date)}{date === today ? ', today' : ''}</small></h3>
              <ul>
                {SLOTS.map((slot) => {
                  const meal = data.days[date]?.[slot];
                  const log = logs.get(mealKey(date, slot));
                  const recipe = meal?.recipeId ? catalog.recipes.get(meal.recipeId) : undefined;
                  const out = meal?.status === 'out' && !log;
                  const again = Boolean(recipe?.batch && !log && [1, 2, 3].some((b) => SLOTS.some((s) => {
                    const before = data.days[addDays(date, -b)]?.[s];
                    return before?.recipeId === recipe.id && before.status === 'planned';
                  })));
                  const canOpen = Boolean(log || meal || date >= today);
                  return (
                    <li key={slot}>
                      <button type="button" className={`meal ${log ? 'eaten' : ''} ${!recipe && !log ? 'open' : ''}`} disabled={!canOpen} onClick={() => setOpen({ date, slot })}>
                        <span className="meal-slot">{SLOT_NAME[slot]}</span>
                        <span className="meal-name">{log ? log.recipeName : out ? 'Not eating at home' : recipe ? recipe.name : canOpen ? 'Choose a meal' : 'Nothing recorded'}</span>
                        <span className="meal-meta">
                          {log && <><Icon name="check" size={14} />Eaten</>}
                          {!log && !out && recipe && (again ? 'Leftovers, reheat' : minutes(recipe.total))}
                          {!log && meal?.locked && <><Icon name="lock" size={14} />Locked</>}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ol>
        {openAhead && hasMeals && index >= 0 && <p className="note">Some meals are open. Choose them one by one, or lock the ones you want to keep and redo the week.</p>}
      </Panel>

      {nutrition.days > 0 && <NutritionPanel week={week} />}

      {open && <MealDialog key={`${open.date}${open.slot}`} date={open.date} slot={open.slot} onClose={() => setOpen(null)} />}
      {clearing && (
        <Confirm title="Clear this week?" action="Clear week" danger onClose={() => setClearing(false)} onConfirm={() => store.update((d) => clearDays(d, week, 7, today), 'Week cleared')}>
          <p>This removes unlocked meals that have not been eaten yet. Locked and eaten meals stay.</p>
        </Confirm>
      )}
    </>
  );
}

const SHOWN: readonly NutrientKey[] = [...ESSENTIAL, 'vitD'];

function NutritionPanel({ week }: { week: string }) {
  const { data, catalog } = useApp();
  const summary = nutritionFor(data, catalog, week, 7);
  const names = new Map(data.members.map((m) => [m.id, m.name]));
  const say = (key: NutrientKey, value: number) => `${value.toLocaleString('en-US', { maximumFractionDigits: NUTRIENT_INFO[key].digits })} ${NUTRIENT_INFO[key].unit}`;
  return (
    <Panel
      title="Nutrition for each person" id="nutrition"
      note={`Daily average over the ${summary.days >= 6.95 ? 'week' : `${summary.days.toFixed(1)} days`} of food planned or eaten, against each person’s own targets.`}
    >
      <ul className="people">
        {summary.members.map((m) => (
          <li key={m.memberId}>
            <h3>{names.get(m.memberId)}</h3>
            <p className="note">{say('kcal', m.perDay[N.kcal]!)} of {say('kcal', m.target[N.kcal]!)}, {say('protein', m.perDay[N.protein]!)} protein of {say('protein', m.target[N.protein]!)}</p>
            {m.short.length === 0
              ? <Notice tone="good" title="Meets all 12 essential targets" />
              : <Notice tone="warning" title={`Short on ${m.short.map((s) => `${NUTRIENT_INFO[s.key].label.toLowerCase()} (${percent(s.share)})`).join(', ')}`} />}
            {m.overSodium && <p className="note">Sodium is above the advised limit: {say('sodium', m.perDay[N.sodium]!)} a day.</p>}
            {m.overSatFat && <p className="note">Saturated fat is above a tenth of calories: {say('satFat', m.perDay[N.satFat]!)} a day.</p>}
          </li>
        ))}
      </ul>
      <details className="as-table">
        <summary>All nutrients</summary>
        <div className="scroll" tabIndex={0} role="region" aria-label="All nutrients for each person">
          <table>
            <thead><tr><th scope="col">Per day</th>{summary.members.map((m) => <th scope="col" key={m.memberId}>{names.get(m.memberId)}</th>)}</tr></thead>
            <tbody>
              {SHOWN.map((key) => (
                <tr key={key}>
                  <th scope="row">{NUTRIENT_INFO[key].label}</th>
                  {summary.members.map((m) => <td key={m.memberId}>{say(key, m.perDay[N[key]]!)} <small>{percent(m.perDay[N[key]]! / m.target[N[key]]!)} of target</small></td>)}
                </tr>
              ))}
              {(['sodium', 'satFat'] as const).map((key) => (
                <tr key={key}>
                  <th scope="row">{NUTRIENT_INFO[key].label} (limit)</th>
                  {summary.members.map((m) => {
                    const t = targetsFor(data.members.find((x) => x.id === m.memberId)!);
                    const limit = key === 'sodium' ? t.sodiumLimit : t.satFatLimit;
                    return <td key={m.memberId}>{say(key, m.perDay[N[key]]!)} <small>limit {say(key, limit)}</small></td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="note">
          Vitamin D is shown but not guaranteed: few foods contain much of it, and most people also get it from sunlight or a supplement. Salt you add at the table is not counted. These are
          general targets, not medical advice.
        </p>
      </details>
    </Panel>
  );
}
