import '../lib/pwaInstall.ts';
import { createRoot } from 'react-dom/client';
import AdminApp from './AdminApp.tsx';
import '../index.css';

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .catch((error) => {
        console.warn('Vortex admin service worker registration skipped:', error);
      });
  });
}

const container = document.getElementById('root') || document.getElementById('admin-root');
if (container) {
  createRoot(container).render(<AdminApp />);
}
