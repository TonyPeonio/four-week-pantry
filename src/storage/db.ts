import { checkData } from '../domain/validate.ts';
import type { AppData, DayPlan } from '../domain/types.ts';

/**
 * The household's database, kept in this browser with IndexedDB. Purchases, pantry lots, pantry events, food logs and
 * plan days are stored one row each; everything else sits in a small key-value table. Every save is one transaction
 * with a revision number, so two open tabs can never silently overwrite each other.
 */

const DB_NAME = 'four-week-pantry';
const DB_VERSION = 1;
const ROW_TABLES = ['purchases', 'lots', 'events', 'foodLogs'] as const;
const KV_KEYS = [
  'schemaVersion', 'createdOn', 'onboarded', 'demo', 'settings', 'members', 'customRecipes', 'customPackages', 'prices', 'ticked', 'costcoWeeks', 'smallPacks',
] as const satisfies readonly (keyof AppData)[];
const TABLES = [...ROW_TABLES, 'days', 'kv'];

export interface Saved { data: AppData; revision: number }

const done = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error('The save was cancelled.'));
    tx.onerror = () => reject(tx.error ?? new Error('The save failed.'));
  });
const answer = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('The database could not be read.'));
  });

export function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const table of ROW_TABLES) if (!db.objectStoreNames.contains(table)) db.createObjectStore(table, { keyPath: 'id' });
      if (!db.objectStoreNames.contains('days')) db.createObjectStore('days', { keyPath: 'date' });
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
    };
    request.onsuccess = () => {
      // Let a newer version of the site in another tab upgrade the database.
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
    request.onerror = () => reject(request.error ?? new Error('The database could not be opened.'));
    request.onblocked = () => reject(new Error('Close other tabs of this site and reload.'));
  });
}

/** Reads everything in one transaction, or null when nothing has been saved yet. */
export async function load(db: IDBDatabase): Promise<Saved | null> {
  const tx = db.transaction(TABLES, 'readonly');
  const kv = tx.objectStore('kv');
  const [revision, ...values] = await Promise.all([
    answer<number | undefined>(kv.get('revision')),
    ...KV_KEYS.map((key) => answer<unknown>(kv.get(key))),
    ...ROW_TABLES.map((table) => answer<unknown[]>(tx.objectStore(table).getAll())),
    answer<unknown[]>(tx.objectStore('days').getAll()),
  ]);
  if (revision === undefined) return null;
  const raw: Record<string, unknown> = {};
  KV_KEYS.forEach((key, i) => (raw[key] = values[i]));
  ROW_TABLES.forEach((table, i) => (raw[table] = values[KV_KEYS.length + i]));
  const days = values.at(-1) as { date: string; meals: DayPlan }[];
  raw.days = Object.fromEntries(days.map((d) => [d.date, d.meals]));
  return { data: checkData(raw), revision };
}

/**
 * Writes the difference between two states. Resolves to the new revision, or null when another tab saved first, in
 * which case nothing is written.
 */
export async function save(db: IDBDatabase, before: AppData | null, next: AppData, expected: number): Promise<number | null> {
  const tx = db.transaction(TABLES, 'readwrite');
  const finished = done(tx);
  const kv = tx.objectStore('kv');
  const current = (await answer<number | undefined>(kv.get('revision'))) ?? 0;
  if (current !== expected) {
    finished.catch(() => {});
    tx.abort();
    return null;
  }
  for (const key of KV_KEYS) if (!before || before[key] !== next[key]) kv.put(next[key], key);
  for (const table of ROW_TABLES) {
    if (before && before[table] === next[table]) continue;
    const objects = tx.objectStore(table);
    if (!before) objects.clear();
    const old = new Map<string, unknown>((before?.[table] ?? []).map((row) => [row.id, row]));
    for (const row of next[table]) {
      if (old.get(row.id) !== row) objects.put(row);
      old.delete(row.id);
    }
    for (const id of old.keys()) objects.delete(id);
  }
  if (!before || before.days !== next.days) {
    const objects = tx.objectStore('days');
    if (!before) objects.clear();
    for (const [date, meals] of Object.entries(next.days)) if (before?.days[date] !== meals) objects.put({ date, meals });
    for (const date of Object.keys(before?.days ?? {})) if (!next.days[date]) objects.delete(date);
  }
  kv.put(expected + 1, 'revision');
  await finished;
  return expected + 1;
}

/** Copies the raw rows out, so nothing is lost if saved data ever fails its checks. */
export async function rescueText(db: IDBDatabase): Promise<string> {
  const tx = db.transaction(TABLES, 'readonly');
  const out: Record<string, unknown> = {};
  for (const table of TABLES) {
    const objects = tx.objectStore(table);
    const [keys, values] = await Promise.all([answer(objects.getAllKeys()), answer(objects.getAll())]);
    out[table] = keys.map((key, i) => ({ key, value: values[i] }));
  }
  return JSON.stringify(out);
}

export async function erase(db: IDBDatabase): Promise<void> {
  const tx = db.transaction(TABLES, 'readwrite');
  const finished = done(tx);
  for (const table of TABLES) tx.objectStore(table).clear();
  await finished;
}
