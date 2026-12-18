import { escapeHtml } from '../lib/formatters.js';
import { icons } from '../lib/icons.js';
import { renderHistoryView } from './views/historyView.js';
import { renderHomeView } from './views/homeView.js';
import { renderSettingsView } from './views/settingsView.js';

export function mountAppShell(rootEl, store) {
  rootEl.innerHTML = `
    <div class="shell">
      <main id="view-host" class="main-content"></main>
      <nav class="bottom-nav" aria-label="Navegación principal">
        <button type="button" class="nav-item" data-tab="home">
          ${icons.home(21)}
          <span>Resumen</span>
        </button>
        <button type="button" class="nav-item" data-tab="credit_card">
          ${icons.card(21)}
          <span>Tarjeta de Crédito</span>
        </button>
        <button type="button" class="nav-item" data-tab="cash">
          ${icons.banknote(21)}
          <span>Efectivo</span>
        </button>
        <button type="button" class="nav-item" data-tab="settings">
          ${icons.settings(21)}
          <span>Ajustes</span>
        </button>
      </nav>
    </div>
    <div id="toast-host"></div>
    <div id="modal-host"></div>
  `;

  const viewHost = rootEl.querySelector('#view-host');
  const toastHost = rootEl.querySelector('#toast-host');

  rootEl.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => store.setActiveTab(btn.dataset.tab));
  });

  const renderToast = (toast) => {
    if (!toast) {
      toastHost.innerHTML = '';
      return;
    }
    toastHost.innerHTML = `
      <div class="toast" role="status" aria-live="polite">
        <span>${escapeHtml(toast.message)}</span>
        ${toast.undoAction ? `<button type="button" class="toast-undo" id="toast-undo-btn">Deshacer</button>` : ''}
      </div>
    `;
    const undoBtn = toastHost.querySelector('#toast-undo-btn');
    if (undoBtn) {
      undoBtn.addEventListener('click', async () => {
        const action = toast.undoAction;
        store.dismissToast();
        await action();
      });
    }
  };

  const render = (state) => {
    if (!state.ready) return;

    rootEl.querySelectorAll('[data-tab]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === state.activeTab);
    });

    if (state.activeTab === 'home') {
      renderHomeView(viewHost, store);
    } else if (state.activeTab === 'credit_card') {
      renderHistoryView(viewHost, store, 'credit_card');
    } else if (state.activeTab === 'cash') {
      renderHistoryView(viewHost, store, 'cash');
    } else if (state.activeTab === 'settings') {
      renderSettingsView(viewHost, store);
    }

    renderToast(state.toast);
  };

  store.subscribe(render);
  render(store.state);
}
