import { createRoot } from 'react-dom/client';
import AdminApp from './AdminApp.tsx';
import '../index.css';

const container = document.getElementById('root') || document.getElementById('admin-root');
if (container) {
  createRoot(container).render(<AdminApp />);
}

