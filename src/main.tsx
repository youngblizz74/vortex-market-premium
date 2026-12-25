import './lib/pwaInstall.ts';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { PreferencesProvider } from './contexts/PreferencesContext.tsx';
import './index.css';

// Register the PWA service worker for supported browsers.
// Keep API/auth traffic network-only; the worker only caches the app shell and static assets.
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .then((reg) => reg.update())
      .catch((error) => {
        console.error('Vortex service worker registration failed:', error);
      });
  });
}

createRoot(document.getElementById('root')!).render(
  <PreferencesProvider>
    <App />
  </PreferencesProvider>
);
