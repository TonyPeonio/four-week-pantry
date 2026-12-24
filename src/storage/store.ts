import { localToday } from '../domain/dates.ts';
import { emptyData } from '../domain/defaults.ts';
import type { AppData } from '../domain/types.ts';
import { erase, load, openDatabase, rescueText, save } from './db.ts';

export type Update = (data: AppData) => AppData;

export interface AppState {
  phase: 'loading' | 'ready' | 'broken';
  data: AppData;
  today: string;
  /** Set when changes cannot be kept in this browser. */
  saveProblem: string | null;
  /** The previous state, for one step of undo. */
  undo: { label: string; data: AppData } | null;
}

/**
 * Holds the data in memory for the page and writes it to the database behind the scenes. A change shows at once; if
 * another tab saved in the meantime, the change is replayed on top of that tab's data.
 */
class Store {
  state: AppState = { phase: 'loading', data: emptyData(localToday()), today: localToday(), saveProblem: null, undo: null };
  private listeners = new Set<() => void>();
  private db: IDBDatabase | null = null;
  private saved: { data: AppData | null; revision: number } = { data: null, revision: 0 };
  private waiting: Update[] = [];
  private busy = false;
  private channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('four-week-pantry');

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  get = () => this.state;

  private set(patch: Partial<AppState>) {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) listener();
  }

  async start() {
    try {
      this.db = await openDatabase();
    } catch {
      this.set({ phase: 'ready', saveProblem: 'This browser is not letting the site store anything, so changes will be lost when you close it.' });
      return;
    }
    try {
      const found = await load(this.db);
      if (found) this.saved = found;
      this.set({ phase: 'ready', data: found?.data ?? this.state.data });
    } catch {
      this.set({ phase: 'broken' });
      return;
    }
    this.channel?.addEventListener('message', () => void this.refresh());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') return;
      this.checkDate();
      void this.refresh();
    });
    setInterval(() => this.checkDate(), 60_000);
  }

  private checkDate() {
    const today = localToday();
    if (today !== this.state.today) this.set({ today });
  }

  /** Picks up changes made in another tab. */
  private async refresh() {
    if (!this.db || this.busy || this.waiting.length) return;
    try {
      const found = await load(this.db);
      if (found && found.revision !== this.saved.revision && !this.busy && !this.waiting.length) {
        this.saved = found;
        this.set({ data: found.data, undo: null });
      }
    } catch {
      // The next save will report any lasting problem.
    }
  }

  /** Applies a change. With a label, it can be undone once. */
  update = (change: Update, undoLabel?: string) => {
    const before = this.state.data;
    const data = change(before);
    if (data === before) return;
    this.waiting.push(change);
    this.set({ data, undo: undoLabel ? { label: undoLabel, data: before } : null });
    void this.flush();
  };

  undo = () => {
    const { undo, data: now } = this.state;
    if (!undo) return;
    // If another tab changed something in between, leave its work alone.
    this.update((data) => (data === now ? undo.data : data));
  };
  dismissUndo = () => this.set({ undo: null });

  private async flush() {
    if (this.busy || !this.db) return;
    this.busy = true;
    try {
      while (this.waiting.length) {
        const target = this.state.data;
        const count = this.waiting.length;
        const revision = await save(this.db, this.saved.data, target, this.saved.revision);
        if (revision !== null) {
          this.saved = { data: target, revision };
          this.waiting.splice(0, count);
          this.channel?.postMessage(revision);
          continue;
        }
        const latest = await load(this.db);
        // The other tab erased everything: write this tab's data as a fresh start.
        this.saved = latest ?? { data: null, revision: 0 };
        if (latest) this.set({ data: this.waiting.reduce((data, change) => change(data), latest.data), undo: null });
      }
      if (this.state.saveProblem) this.set({ saveProblem: null });
    } catch {
      this.set({ saveProblem: 'Your latest changes could not be saved in this browser. Save a backup file from Settings so you do not lose them.' });
    } finally {
      this.busy = false;
    }
  }

  rescue = async () => (this.db ? rescueText(this.db) : '');

  /** Deletes everything stored in this browser. */
  eraseAll = async () => {
    this.waiting = [];
    while (this.busy) await new Promise((resolve) => setTimeout(resolve, 20));
    if (this.db) await erase(this.db);
    this.waiting = [];
    this.saved = { data: null, revision: 0 };
    this.set({ phase: 'ready', data: emptyData(localToday()), today: localToday(), saveProblem: null, undo: null });
    this.channel?.postMessage(0);
  };
}

export const store = new Store();
