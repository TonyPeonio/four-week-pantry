import { useState } from 'react';
import { addOnHand, updateSettings } from '../domain/commands.ts';
import { DAY_NAMES } from '../domain/dates.ts';
import { store } from '../storage/store.ts';
import { runJob } from '../worker/client.ts';
import { go, useApp } from './app-state.tsx';
import { MODES, MODE_INFO } from './format.ts';
import { Household } from './Household.tsx';
import { BudgetSettings, FoodChoices } from './pages/Settings.tsx';
import { Button, Chips, Choice, Notice, Panel, SelectField } from './parts.tsx';

/** Long-lasting foods many kitchens already have, with a typical part-used amount in grams. */
const STAPLES: [id: string, grams: number][] = [
  ['salt', 350], ['olive_oil', 350], ['canola_oil', 650], ['chili_powder', 45], ['cumin', 35], ['oregano', 15], ['garlic_powder', 50], ['cinnamon', 35], ['curry_powder', 30],
  ['white_rice', 900], ['pasta', 450], ['oats', 600], ['ww_flour', 1100], ['baking_powder', 110], ['honey', 170], ['peanut_butter', 230], ['soy_sauce', 220], ['mayo', 400], ['butter', 225],
];

export function Welcome() {
  const { data, today, catalog, planning, plan, thisWeek } = useApp();
  const [kitchen, setKitchen] = useState<string[]>([]);
  const [opening, setOpening] = useState(false);
  const [failed, setFailed] = useState(false);
  const s = data.settings;

  const openDemo = () => {
    setOpening(true);
    setFailed(false);
    runJob({ type: 'demo', today }).then((demo) => store.update(() => demo)).then(() => go('budget'), () => setFailed(true)).finally(() => setOpening(false));
  };
  const finish = async (withPlan: boolean) => {
    // Ask the browser not to clear this site's data when space runs low.
    void navigator.storage?.persist?.().catch(() => false);
    store.update((d) => ({
      ...STAPLES.filter(([id]) => kitchen.includes(id)).reduce((x, [id, grams]) => addOnHand(x, catalog, today, { ingredientId: id, grams, location: catalog.ingredients.get(id)!.home }), d),
      onboarded: true,
    }));
    go(withPlan ? 'meals' : 'budget');
    if (withPlan) await plan(thisWeek, 28);
  };

  return (
    <main className="welcome" id="main">
      <header>
        <p className="wordmark">Four-Week Pantry</p>
        <h1>A grocery budget that looks at four weeks, not one receipt</h1>
        <p>Plan meals for everyone at home, buy in bulk only when it pays off, and see what you really spend at Costco and Walmart. Everything you enter stays in this browser.</p>
        <Button icon="right" busy={opening} onClick={openDemo}>Look around with a demo household</Button>
        {failed && <Notice tone="bad" live>The demo could not be opened. Please try again.</Notice>}
      </header>

      <Panel title="Who are you cooking for?" note="These are placeholders. Replace them with your own household, because portions and nutrition targets depend on them."><Household /></Panel>
      <Panel title="What would you like to spend?" note="Groceries only. You can change any of this later."><BudgetSettings bare /></Panel>
      <Panel title="How do you like to eat and shop?">
        <Choice legend="Planning mode" value={s.mode} options={MODES.map((m) => ({ value: m, label: MODE_INFO[m].name }))} onChange={(mode) => store.update((d) => updateSettings(d, { mode }))} />
        <p className="note">{MODE_INFO[s.mode].blurb}</p>
        <FoodChoices />
        <div className="fields">
          <SelectField
            label="Shopping day" hint="Your weeks start on this day. It is set to today, so your first week is a full one." value={String(s.weekStart)}
            options={DAY_NAMES.map((d, i) => ({ value: String(i), label: d }))} onChange={(n) => store.update((d) => updateSettings(d, { weekStart: Number(n) }))}
          />
        </div>
      </Panel>
      <Panel title="Already in your kitchen?">
        <Chips
          legend="Tick what you have" hint="Each counts as roughly half a package, so your first list is not full of things you own. Set exact amounts later in Pantry."
          options={STAPLES.map(([id]) => ({ value: id, label: catalog.ingredients.get(id)!.name }))} selected={kitchen}
          onToggle={(id) => setKitchen(kitchen.includes(id) ? kitchen.filter((x) => x !== id) : [...kitchen, id])}
        />
      </Panel>
      <div className="row finish">
        <Button kind="primary" icon="spark" busy={planning.busy} onClick={() => void finish(true)}>Plan our first four weeks</Button>
        <Button onClick={() => void finish(false)}>Skip the plan for now</Button>
      </div>
    </main>
  );
}
