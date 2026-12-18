import { icons } from '../../lib/icons.js';
import { escapeHtml, formatMoney, formatShortDate, round2, toLocalDateKey } from '../../lib/formatters.js';

/**
 * Cumulative extra income modal for Resumen.
 * Adds income entries in DOP (account: 'extra_income') so they accumulate
 * toward Ahorro without mixing into Efectivo or Tarjeta de Crédito expense tabs.
 */
export function openExtraIncomeSheet(store) {
  const host = document.getElementById('modal-host');

  const render = () => {
    const { transactions, activeMonth } = store.state;
    const monthExtras = transactions.filter(
      (tx) => tx && tx.type === 'income' && tx.date.startsWith(activeMonth)
    );
    const totalExtras = round2(monthExtras.reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0));

    host.innerHTML = `
      <div class="modal-backdrop" id="extra-backdrop">
        <form class="sheet" id="extra-form" novalidate>
          <div class="sheet-handle"></div>
          <div class="sheet-header">
            <h3 class="sheet-title">Ingresos extra</h3>
            <button type="button" class="icon-btn" id="extra-close" aria-label="Cerrar">${icons.close(18)}</button>
          </div>

          <p class="hint-text">
            Se acumulan junto a tu salario para calcular tu balance de <strong>Ahorro</strong> del mes.
          </p>

          <div class="field">
            <span class="cat-group-label">Monto en pesos</span>
            <div class="amount-hero-wrap">
              <span style="font-size:18px;font-weight:700;color:var(--text-secondary);">RD$</span>
              <input id="extra-amount" class="amount-hero-input tabular-nums" type="number" inputmode="decimal" step="0.01" min="0.01" placeholder="0.00" required />
            </div>
          </div>

          <div class="field-grid-2">
            <div class="field">
              <label class="field-label" for="extra-date">Fecha</label>
              <input id="extra-date" class="input" type="date" value="${toLocalDateKey()}" required />
            </div>
            <div class="field">
              <label class="field-label" for="extra-concept">Concepto</label>
              <input id="extra-concept" class="input" type="text" placeholder="Ej. Bono, venta…" maxlength="80" />
            </div>
          </div>

          <p class="error-text" id="extra-error" hidden></p>

          <button type="submit" class="btn btn-primary btn-block">Registrar Ingreso</button>

          ${monthExtras.length > 0 ? `
            <div class="field" style="margin-top:4px;">
              <div class="section-header">
                <span class="cat-group-label">Acumulados este mes (${monthExtras.length})</span>
                <span class="tabular-nums" style="font-size:12px;font-weight:700;color:var(--income);">+${formatMoney(totalExtras, 'DOP')}</span>
              </div>
              <div class="tx-list">
                ${monthExtras.map((tx) => `
                  <div class="fixed-row" style="cursor:default;">
                    <div class="tx-left" style="flex:1;min-width:0;">
                      <div class="tx-emoji">🌷</div>
                      <div class="tx-meta">
                        <div class="tx-title">${escapeHtml(tx.note || 'Ingreso extra')}</div>
                        <div class="tx-sub">${escapeHtml(formatShortDate(tx.date))}</div>
                      </div>
                    </div>
                    <div style="display:flex;align-items:center;gap:10px;">
                      <span class="tx-amount tabular-nums text-income">+${formatMoney(tx.amount, tx.currency || 'DOP')}</span>
                      <button type="button" class="icon-btn" data-del-extra="${escapeHtml(tx.id)}" aria-label="Eliminar ingreso" style="width:30px;height:30px;">
                        ${icons.trash(14)}
                      </button>
                    </div>
                  </div>
                `).join('')}
              </div>
            </div>
          ` : ''}
        </form>
      </div>
    `;

    const close = () => { host.innerHTML = ''; };
    host.querySelector('#extra-close').addEventListener('click', close);
    host.querySelector('#extra-backdrop').addEventListener('click', (e) => {
      if (e.target.id === 'extra-backdrop') close();
    });

    host.querySelectorAll('[data-del-extra]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await store.deleteTransaction(btn.dataset.delExtra);
        render();
      });
    });

    host.querySelector('#extra-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const numAmt = Number(host.querySelector('#extra-amount').value);
      const concept = host.querySelector('#extra-concept').value.trim();
      const date = host.querySelector('#extra-date').value || toLocalDateKey();
      const errEl = host.querySelector('#extra-error');

      if (!(numAmt > 0)) {
        errEl.textContent = 'Ingresa un monto mayor a 0.';
        errEl.hidden = false;
        return;
      }

      await store.addTransaction(
        {
          type: 'income',
          account: 'extra_income',
          currency: 'DOP',
          amount: round2(numAmt),
          categoryId: 'cat-extra',
          date,
          note: concept || 'Ingreso extra',
        },
        {
          toastMessage: `Ingreso extra: +${formatMoney(numAmt, 'DOP')}`,
          allowUndo: true,
        }
      );
      close();
    });
  };

  render();
}
