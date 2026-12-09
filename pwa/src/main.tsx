import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@/assets/ui.css';
import './pwa.css';
import { App } from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Offline shell. Service workers need HTTPS, so local http:// previews simply skip this.
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('./sw.js').catch(() => undefined);
}
