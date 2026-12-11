import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { ToastProvider } from './components/ui/Toast';
import { StoreProvider } from './lib/store';
import './styles/global.css';
import './styles/ui.css';
import { registerSW } from 'virtual:pwa-register';

// Aplicación instalada (PWA): con registerType 'autoUpdate', al activarse una versión
// nueva la página se recarga sola. Además se comprueba si hay versión nueva cada vez
// que se vuelve a la app (en el móvil suele quedarse abierta días en segundo plano).
registerSW({
  immediate: true,
  onRegisteredSW(_url, registro) {
    if (!registro) return;
    const comprobar = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) void registro.update().catch(() => undefined);
    };
    document.addEventListener('visibilitychange', comprobar);
    window.setInterval(comprobar, 60 * 60 * 1000);
  },
});

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <ToastProvider>
      <StoreProvider>
        <App />
      </StoreProvider>
    </ToastProvider>
  </StrictMode>,
);
