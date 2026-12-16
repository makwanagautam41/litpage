import { createRoot } from 'react-dom/client';
import './lib/linkGuard.ts';
import './lib/sidebarHistory.ts';
import { initPwa } from './lib/pwa.ts';
import './styles/base.css';
import { App } from './App.tsx';

initPwa();

createRoot(document.getElementById('lit-app')!).render(<App />);
