import '@fontsource-variable/bricolage-grotesque/wdth.css';
import '@fontsource-variable/figtree/wght.css';
import './ui/styles.css';
import { createRoot } from 'react-dom/client';
import { store } from './storage/store.ts';
import { App } from './ui/App.tsx';

void store.start();
createRoot(document.getElementById('root')!).render(<App />);
