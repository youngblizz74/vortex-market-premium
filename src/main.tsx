import './lib/pwaInstall.ts';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { PreferencesProvider } from './contexts/PreferencesContext.tsx';
import { initPwaAutoUpdater } from './lib/swUpdate.ts';
import './index.css';

// Register the PWA service worker and automatically apply updates when a new Market build deploys.
initPwaAutoUpdater('Vortex');

createRoot(document.getElementById('root')!).render(
  <PreferencesProvider>
    <App />
  </PreferencesProvider>
);
