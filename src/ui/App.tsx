import { Component, useEffect, useRef, useState, type ReactNode } from 'react';
import { weekRange } from '../domain/dates.ts';
import { InvalidData, readBackup } from '../domain/validate.ts';
import { store } from '../storage/store.ts';
import { AppProvider, go, useApp, useRoute, useStore } from './app-state.tsx';
import { saveBackupFile, saveFile } from './files.ts';
import { count } from './format.ts';
import { BudgetPage } from './pages/Budget.tsx';
import { MealsPage } from './pages/Meals.tsx';
import { PantryPage } from './pages/Pantry.tsx';
import { ReceiptsPage } from './pages/Receipts.tsx';
import { SettingsPage } from './pages/Settings.tsx';
import { ShoppingPage } from './pages/Shopping.tsx';
import { Button, Confirm, Icon, IconButton, Notice, type IconName } from './parts.tsx';
import { PurchaseDialog } from './PurchaseDialog.tsx';
import { Welcome } from './Welcome.tsx';

const PAGES: { id: IconName; label: string; page: () => ReactNode }[] = [
  { id: 'budget', label: 'Budget', page: BudgetPage },
  { id: 'meals', label: 'Meals', page: MealsPage },
  { id: 'shopping', label: 'Shopping', page: ShoppingPage },
  { id: 'pantry', label: 'Pantry', page: PantryPage },
  { id: 'receipts', label: 'Receipts', page: ReceiptsPage },
  { id: 'settings', label: 'Settings', page: SettingsPage },
];

export function App() {
  const { phase } = useStore();
  if (phase === 'loading') return <p className="starting">Opening your pantry…</p>;
  if (phase === 'broken') return <Broken />;
  return <Boundary><AppProvider><Shell /></AppProvider></Boundary>;
}

function Shell() {
  const { data, thisWeek, entry, openEntry } = useApp();
  const { saveProblem } = useStore();
  const { page } = useRoute();
  const [leaving, setLeaving] = useState(false);
  const current = PAGES.find((p) => p.id === page) ?? PAGES[0]!;
  const title = useRef<HTMLHeadingElement>(null);
  const first = useRef(true);
  useEffect(() => {
    document.title = data.onboarded ? `${current.label} · Four-Week Pantry` : 'Four-Week Pantry';
    if (first.current) {
      first.current = false;
      return;
    }
    window.scrollTo(0, 0);
    title.current?.focus({ preventScroll: true });
  }, [current.label, data.onboarded]);

  const problem = saveProblem && <Notice tone="bad" live title="Changes are not being saved" action={<Button small onClick={() => saveBackupFile(data)}>Save a backup file</Button>}>{saveProblem}</Notice>;
  if (!data.onboarded) return <>{problem}<Welcome /><UndoBar /></>;
  const Page = current.page;
  return (
    <div className="shell">
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); title.current?.focus(); }}>Skip to content</a>
      <nav className="rail" aria-label="Main">
        <p className="wordmark">Four-Week Pantry</p>
        <ul>{PAGES.map((p) => <li key={p.id} className={p.id}><a href={`#/${p.id}`} aria-current={p.id === current.id ? 'page' : undefined}><Icon name={p.id} size={22} /><span>{p.label}</span></a></li>)}</ul>
      </nav>
      <main id="main" className={`page ${current.id}`}>
        <header className="page-head">
          <div><h1 ref={title} tabIndex={-1}>{current.label}</h1><p>This week: {weekRange(thisWeek)}</p></div>
          {current.id !== 'settings' && <a className="gear" href="#/settings" aria-label="Settings"><Icon name="settings" size={24} /></a>}
        </header>
        {problem}
        {data.demo && (
          <Notice tone="info" title="You are looking at a made-up household" action={<Button small kind="primary" onClick={() => setLeaving(true)}>Start with my own</Button>}>
            Change anything you like. None of it is real.
          </Notice>
        )}
        <RuledOut />
        <Page />
      </main>
      {entry && <PurchaseDialog key={entry.draft.id} entry={entry} onClose={() => openEntry(null)} />}
      {leaving && (
        <Confirm title="Leave the demo?" action="Start with my own" onClose={() => setLeaving(false)} onConfirm={() => void store.eraseAll().then(() => go('budget'))}>
          <p>The demo household will be cleared and you can set up your own.</p>
        </Confirm>
      )}
      <UndoBar />
    </div>
  );
}

/** Food choices can change after meals are planned. Nobody should be served something they now avoid. */
function RuledOut() {
  const { ruledOut, replaceRuledOut, planning } = useApp();
  if (!ruledOut.length) return null;
  return (
    <Notice
      tone="warning" title={`${count(ruledOut.length, 'planned meal')} ${ruledOut.length === 1 ? 'uses' : 'use'} something you have ruled out`}
      action={<Button small kind="primary" busy={planning.busy} onClick={() => void replaceRuledOut()}>Replace {ruledOut.length === 1 ? 'it' : 'them'}</Button>}
    >
      {[...new Set(ruledOut.map((r) => r.name))].join('; ')}. The rest of your plan will stay as it is.
    </Notice>
  );
}

const UNDO_MS = 9000;

function UndoBar() {
  const { undo } = useStore();
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (!undo || held) return;
    const timer = setTimeout(store.dismissUndo, UNDO_MS);
    return () => clearTimeout(timer);
  }, [undo, held]);
  return (
    <div className="undo-slot" role="status">
      {undo && (
        <div className="undo" onMouseEnter={() => setHeld(true)} onMouseLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
          <span>{undo.label}</span>
          <button type="button" onClick={() => { setHeld(false); store.undo(); }}>Undo</button>
          <IconButton icon="close" label="Dismiss" onClick={() => { setHeld(false); store.dismissUndo(); }} />
        </div>
      )}
    </div>
  );
}

/** Shown when saved data cannot be read. Nothing is deleted unless the household asks for it. */
function Broken() {
  const [erasing, setErasing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <main className="welcome" id="main">
      <h1>Your saved data could not be opened</h1>
      <p>It is still in this browser and nothing has been deleted. Try reloading first. If that does not help, save a copy of the data, then restore a backup or start again.</p>
      <div className="row">
        <Button kind="primary" onClick={() => location.reload()}>Reload</Button>
        <Button icon="file" onClick={() => void store.rescue().then((text) => saveFile('four-week-pantry-rescue.json', text), () => setProblem('The data could not be copied.'))}>Save a copy of the data</Button>
        <label className="button plain">Restore a backup<input className="sr" type="file" accept="application/json,.json" onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void file.text().then(readBackup).then(async (data) => { await store.eraseAll(); store.update(() => data); }).catch((error: unknown) => setProblem(error instanceof InvalidData ? error.message : 'This file could not be read.'));
        }} /></label>
        <Button kind="danger" onClick={() => setErasing(true)}>Erase and start again</Button>
      </div>
      {problem && <Notice tone="bad" live>{problem}</Notice>}
      {erasing && <Confirm title="Erase the saved data?" action="Erase" danger onClose={() => setErasing(false)} onConfirm={() => void store.eraseAll()}><p>This cannot be undone.</p></Confirm>}
    </main>
  );
}

class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch(error: Error) {
    console.error(error);
  }
  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="welcome" id="main">
        <h1>Something went wrong on this page</h1>
        <p>Your data is safe. Reload to continue. If it happens again, save a backup file so you have a copy.</p>
        <div className="row"><Button kind="primary" onClick={() => { location.hash = '#/budget'; location.reload(); }}>Reload</Button><Button icon="file" onClick={() => saveBackupFile(store.get().data)}>Save a backup file</Button></div>
      </main>
    );
  }
}
