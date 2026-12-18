import { icons } from '../../lib/icons.js';
import { escapeHtml } from '../../lib/formatters.js';

export function openQuickRateModal(store, onClose) {
  const host = document.getElementById('modal-host');
  const currentRate = store.state.settings.exchangeRate || 60;

  host.innerHTML = `
    <div class="modal-backdrop center" id="rate-backdrop">
      <form class="modal-card" id="rate-form" novalidate>
        <div class="sheet-header">
          <h3 class="sheet-title">Tasa de cambio</h3>
          <button type="button" class="icon-btn" id="rate-close" aria-label="Cerrar">
            ${icons.close(18)}
          </button>
        </div>
        <p class="hint-text">
          Se usa para calcular tu total unificado en RD$, el resumen del mes y los presupuestos.
        </p>
        <div class="field">
          <label class="field-label" for="quick-rate-input">1 US$ equivale a (RD$)</label>
          <input
            id="quick-rate-input"
            class="input tabular-nums"
            type="number"
            inputmode="decimal"
            step="0.01"
            min="0.01"
            value="${escapeHtml(currentRate)}"
            required
          />
        </div>
        <p class="error-text" id="rate-error" hidden></p>
        <button type="submit" class="btn btn-primary btn-block">Guardar tasa</button>
      </form>
    </div>
  `;

  const close = () => {
    host.innerHTML = '';
    if (onClose) onClose();
  };

  host.querySelector('#rate-close').addEventListener('click', close);
  host.querySelector('#rate-backdrop').addEventListener('click', (e) => {
    if (e.target.id === 'rate-backdrop') close();
  });

  const input = host.querySelector('#quick-rate-input');
  input.focus();
  input.select();

  host.querySelector('#rate-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const val = Number(input.value);
    const errEl = host.querySelector('#rate-error');
    if (!Number.isFinite(val) || val <= 0) {
      errEl.textContent = 'Ingresa una tasa mayor a 0.';
      errEl.hidden = false;
      return;
    }
    await store.updateSettings({ exchangeRate: val });
    store.showToast(`Tasa actualizada: US$1 = RD$${val.toFixed(2)}`);
    close();
  });
}
