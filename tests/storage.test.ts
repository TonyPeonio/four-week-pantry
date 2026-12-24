import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { budgetView } from '../src/domain/budget.ts';
import { buildCatalog } from '../src/domain/catalog.ts';
import { toggleTick, updateSettings } from '../src/domain/commands.ts';
import { addDays } from '../src/domain/dates.ts';
import { emptyData } from '../src/domain/defaults.ts';
import { buildDemo } from '../src/domain/demo.ts';
import { project } from '../src/domain/shopping.ts';
import type { AppData } from '../src/domain/types.ts';
import { InvalidData, backupText, checkData, readBackup } from '../src/domain/validate.ts';
import { nutritionFor } from '../src/domain/weekNutrition.ts';
import { erase, load, openDatabase, save } from '../src/storage/db.ts';
import { NOW, TODAY, buy } from './helpers.ts';

const demo = buildDemo(TODAY);

describe('demo household', () => {
  const view = budgetView(demo, project(demo, buildCatalog(demo), TODAY), TODAY);

  it('has a believable four weeks of real records', () => {
    expect(demo.purchases.length).toBeGreaterThanOrEqual(5);
    expect(view.weeks.filter((w) => w.index <= 0).every((w) => w.actualCents > 0)).toBe(true);
    expect(view.rolling.trackedWeeks).toBe(4);
    expect(view.rolling.actualCents).toBeLessThan(105000);
    expect(view.rolling.actualCents).toBeGreaterThan(60000);
    expect(view.weeks.some((w) => w.index <= 0 && w.wasteCents > 0)).toBe(true);
    expect(view.inventoryCents).toBeGreaterThan(2000);
  });

  it('has a bulk week above $250 and lighter weeks around it', () => {
    const past = view.weeks.filter((w) => w.index <= 0).map((w) => w.actualCents);
    expect(Math.max(...past)).toBeGreaterThan(25000);
    expect(Math.min(...past)).toBeLessThan(20000);
  });

  it('eats almost entirely from recorded purchases', () => {
    const tracked = demo.foodLogs.flatMap((l) => l.taken).reduce((s, t) => s + t.cents, 0);
    const untracked = demo.foodLogs.flatMap((l) => l.untracked).reduce((s, t) => s + t.cents, 0);
    expect(untracked / (tracked + untracked)).toBeLessThan(0.02);
  });

  it('plans the next three weeks with full nutrition', () => {
    const start = demo.settings.weekStart;
    expect(start).toBe(2);
    for (let w = 1; w <= 3; w++) expect(nutritionFor(demo, buildCatalog(demo), addDays(TODAY, w * 7 - 2), 7).adequate).toBe(true);
  });

  it('passes the same checks as any saved data', () => {
    expect(checkData(structuredClone(demo))).toEqual(demo);
  });
});

describe('backups', () => {
  it('restore exactly what was saved', () => {
    expect(readBackup(backupText(demo, NOW))).toEqual(demo);
  });

  it('refuse files that are not backups, without touching anything', () => {
    for (const bad of ['', 'hello', '[]', '{"kind":"other"}', '{"kind":"four-week-pantry-backup"}', 'null']) expect(() => readBackup(bad)).toThrow(InvalidData);
  });

  it('refuse damaged data and say where', () => {
    const broken = (change: (d: AppData) => void) => {
      const copy = structuredClone(demo);
      change(copy);
      return () => checkData(copy);
    };
    expect(broken((d) => ((d.purchases[0]!.lines[0] as { cents: unknown }).cents = 'lots'))).toThrow(/purchases\[0\]\.lines\[0\]\.cents/);
    expect(broken((d) => (d.purchases[0]!.date = '2026-02-31'))).toThrow(/date/);
    expect(broken((d) => (d.members = []))).toThrow(/at least one person/);
    expect(broken((d) => d.purchases.push(d.purchases[0]!))).toThrow(/same entry twice/);
    expect(broken((d) => (d.settings.stores = { costco: false, walmart: false }))).toThrow(/store/);
    expect(broken((d) => (d.schemaVersion = 99))).toThrow(/newer version/);
    expect(broken((d) => (d.lots[0]!.ingredientId = 'plutonium'))).toThrow(/food this site knows/);
  });

  it('fill in settings that did not exist when the backup was made', () => {
    const old = structuredClone(emptyData(TODAY)) as unknown as { settings: Record<string, unknown> };
    delete old.settings.maxSupplyWeeks;
    expect(checkData(old).settings.maxSupplyWeeks).toBe(12);
  });

  it('drop unknown and dangerous keys', () => {
    const odd = JSON.parse(JSON.stringify(emptyData(TODAY)).replace('"prices":{}', '"extra":1,"prices":{"__proto__":{"cents":1,"date":"2026-12-24","source":"manual"}}'));
    const clean = checkData(odd);
    expect('extra' in clean).toBe(false);
    expect(Object.keys(clean.prices)).toEqual([]);
  });
});

describe('the browser database', () => {
  let db: IDBDatabase;
  beforeEach(async () => {
    db = await openDatabase();
    await erase(db);
  });

  it('starts empty and gives back what was saved', async () => {
    expect(await load(db)).toBeNull();
    expect(await save(db, null, demo, 0)).toBe(1);
    const found = (await load(db))!;
    expect(found.revision).toBe(1);
    const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : 1);
    const sorted = (d: AppData) => ({ ...d, purchases: [...d.purchases].sort(byId), lots: [...d.lots].sort(byId), events: [...d.events].sort(byId), foodLogs: [...d.foodLogs].sort(byId) });
    expect(sorted(found.data)).toEqual(sorted(demo));
  });

  it('saves only the difference, including deletions', async () => {
    const first = buy(emptyData(TODAY), {});
    await save(db, null, first, 0);
    const second = updateSettings({ ...first, purchases: [], lots: [] }, { fourWeekTargetCents: 80000 });
    await save(db, first, second, 1);
    const found = (await load(db))!;
    expect(found.data.purchases).toEqual([]);
    expect(found.data.lots).toEqual([]);
    expect(found.data.events).toHaveLength(1);
    expect(found.data.settings.fourWeekTargetCents).toBe(80000);
  });

  it('refuses to overwrite another tab’s newer save', async () => {
    const start = emptyData(TODAY);
    await save(db, null, start, 0);
    const other = toggleTick(start, TODAY, 'a');
    expect(await save(db, start, other, 1)).toBe(2);
    expect(await save(db, start, updateSettings(start, { mode: 'premium' }), 1)).toBeNull();
    const found = (await load(db))!;
    expect(found.data.ticked[TODAY]).toEqual(['a']);
    expect(found.data.settings.mode).toBe('balanced');
  });
});
