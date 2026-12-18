import { IndexedDbRepository } from './db/indexedDbRepository.js';
import { FinanceStore } from './state/store.js';
import { mountAppShell } from './ui/appShell.js';

async function bootstrap() {
  const rootEl = document.getElementById('app');
  const repo = new IndexedDbRepository();
  const store = new FinanceStore(repo);

  try {
    await store.init();
    mountAppShell(rootEl, store);

    if (typeof window !== 'undefined' && window.matchMedia) {
      window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
        if (store.state.settings.theme === 'system') {
          store.applyTheme('system');
        }
      });
    }

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  } catch (err) {
    rootEl.innerHTML = `
      <div class="boot-loader">
        <div class="boot-badge"><img src="./icons/icon.svg" alt="Chancho" width="68" height="68" /></div>
        <p class="boot-text">No se pudo iniciar la aplicación: ${err?.message || 'Error desconocido'}</p>
      </div>
    `;
  }
}

bootstrap();
