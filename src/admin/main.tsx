import '../lib/pwaInstall.ts';
import { createRoot } from 'react-dom/client';
import AdminApp from './AdminApp.tsx';
import '../index.css';

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL, updateViaCache: 'none' })
      .then((reg) => reg.update())
      .catch((error) => {
        console.error('Vortex admin service worker registration failed:', error);
      });
  });
}

const container = document.getElementById('root') || document.getElementById('admin-root');
if (container) {
  createRoot(container).render(<AdminApp />);
}
