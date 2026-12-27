import '../lib/pwaInstall.ts';
import { createRoot } from 'react-dom/client';
import AdminApp from './AdminApp.tsx';
import { initPwaAutoUpdater } from '../lib/swUpdate.ts';
import '../index.css';

initPwaAutoUpdater('Vortex admin');

const container = document.getElementById('root') || document.getElementById('admin-root');
if (container) {
  createRoot(container).render(<AdminApp />);
}
