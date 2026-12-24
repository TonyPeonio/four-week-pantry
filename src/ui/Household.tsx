import { MAX_HOUSEHOLD, removeMember, setHouseholdSize, updateMember } from '../domain/commands.ts';
import { calorieNeed, proteinNeed } from '../domain/nutrition.ts';
import type { Activity, Goal, Member, Sex } from '../domain/types.ts';
import { store } from '../storage/store.ts';
import { useApp } from './app-state.tsx';
import { ACTIVITY_NAME, GOAL_NAME, tidy } from './format.ts';
import { Button, NumberField, SelectField, Stepper, TextField } from './parts.tsx';

const LB = 0.45359237;
const list = <T extends string>(names: Record<T, string>) => (Object.entries(names) as [T, string][]).map(([value, label]) => ({ value, label }));

/** Everyone the meals are for, with what the nutrition targets need to know about them. */
export function Household() {
  const { data } = useApp();
  return (
    <div className="household">
      <div className="size">
        <span id="size-label">People in the household</span>
        <Stepper label="People in the household" value={data.members.length} min={1} max={MAX_HOUSEHOLD} onChange={(n) => store.update((d) => setHouseholdSize(d, n), 'Household size changed')} />
      </div>
      <ul>{data.members.map((m, i) => <Person key={m.id} member={m} index={i} />)}</ul>
      <p className="note">For babies under one, leave them out and follow your pediatrician’s advice.</p>
    </div>
  );
}

function Person({ member: m, index }: { member: Member; index: number }) {
  const { data } = useApp();
  const us = data.settings.units === 'us';
  const set = (patch: Partial<Member>) => store.update((d) => updateMember(d, m.id, patch));
  const inches = Math.round((m.heightCm / 2.54) * 2) / 2;
  const feet = Math.floor(inches / 12);
  const height = (f: number, i: number) => set({ heightCm: Math.min(250, Math.max(50, (f * 12 + i) * 2.54)) });
  const clear = (key: 'kcalOverride' | 'proteinOverride', value: number) => store.update((d) => {
    if (value > 0) return updateMember(d, m.id, { [key]: value });
    return { ...d, members: d.members.map((x) => {
      if (x.id !== m.id) return x;
      const next = { ...x };
      delete next[key];
      return next;
    }) };
  });
  return (
    <li className="person">
      <fieldset>
        <legend>{m.name || `Person ${index + 1}`}</legend>
        <div className="fields">
          <TextField label="Name" value={m.name} max={60} onChange={(name) => set({ name })} />
          <NumberField label="Age" whole value={m.age} min={1} max={110} onChange={(age) => set({ age })} />
          <SelectField<Sex> label="Sex, for nutrient targets" value={m.sex} options={[{ value: 'female', label: 'Female' }, { value: 'male', label: 'Male' }]} onChange={(sex) => set({ sex })} />
          {us ? (
            <div className="pair">
              <NumberField label="Height, feet" whole value={feet} min={1} max={8} onChange={(f) => height(f, inches - feet * 12)} />
              <NumberField label="Inches" value={tidy(inches - feet * 12, 1)} digits={1} min={0} max={11.5} onChange={(i) => height(feet, i)} />
            </div>
          ) : <NumberField label="Height" suffix="cm" digits={0} value={m.heightCm} min={50} max={250} onChange={(heightCm) => set({ heightCm })} />}
          <NumberField
            label="Weight" suffix={us ? 'lb' : 'kg'} digits={us ? 0 : 1} value={us ? m.weightKg / LB : m.weightKg} min={us ? 12 : 5} max={us ? 770 : 350}
            onChange={(w) => set({ weightKg: us ? w * LB : w })}
          />
          <SelectField<Activity> label="Activity" value={m.activity} options={list(ACTIVITY_NAME)} onChange={(activity) => set({ activity })} />
          {m.age >= 19 && <SelectField<Goal> label="Weight goal" value={m.goal} options={list(GOAL_NAME)} onChange={(goal) => set({ goal })} />}
        </div>
        <details>
          <summary>Set their own targets</summary>
          <div className="fields">
            <NumberField label="Calories a day" hint="Leave empty to work it out" whole value={m.kcalOverride ?? null} empty={0} min={500} max={8000} onChange={(n) => clear('kcalOverride', n)} />
            <NumberField label="Protein a day, grams" hint="Leave empty to work it out" whole value={m.proteinOverride ?? null} empty={0} min={5} max={400} onChange={(n) => clear('proteinOverride', n)} />
          </div>
        </details>
        <div className="person-foot">
          <p className="note">About {calorieNeed(m).toLocaleString('en-US')} calories and {proteinNeed(m)} g protein a day.</p>
          {data.members.length > 1 && <Button small kind="quiet" icon="trash" onClick={() => store.update((d) => removeMember(d, m.id), `${m.name || 'Person'} removed`)}>Remove</Button>}
        </div>
      </fieldset>
    </li>
  );
}
