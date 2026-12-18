import { icons } from '../../lib/icons.js';
import { escapeHtml, formatMoney, round2, toLocalDateKey } from '../../lib/formatters.js';

/**
 * Dedicated expense modal for the Efectivo tab.
 * Completely independent from Credit Card:
 * - Always DOP (pesos) and account: 'cash' (no currency or account selectors)
 * - In create mode: 1 fixed option (Aporte Familiar) + Otros (amount + concept)
 */
export function openCashExpenseSheet(store, options = {}) {
  const host = document.getElementById('modal-host');
  const existing = options.transaction || null;
  const isEdit = Boolean(existing);
  const { categories } = store.state;

  const familiaCat = categories.find((c) => c.id === 'cat-familia') || {
    id: 'cat-familia',
    name: 'Aporte Familiar',
    emoji: '🏡',
    expectedAmount: 5000,
  };
  const familiaAmount = round2(Number(familiaCat.expectedAmount) || 5000);

  let amount = existing && existing.amount ? String(existing.amount) : '';
  let concept = existing && existing.note ? existing.note : '';
  let date = existing && existing.date ? existing.date : toLocalDateKey();

  const render = () => {
    host.innerHTML = `
      <div class="modal-backdrop" id="cash-backdrop">
        <form class="sheet" id="cash-form" novalidate>
          <div class="sheet-handle"></div>
          <div class="sheet-header">
            <h3 class="sheet-title">${isEdit ? 'Editar gasto en efectivo' : 'Registrar gasto en efectivo'}</h3>
            <button type="button" class="icon-btn" id="cash-close" aria-label="Cerrar">${icons.close(18)}</button>
          </div>

          ${!isEdit ? `
            <div class="field">
              <span class="cat-group-label">Gasto fijo · toca para autoregistrar</span>
              <button type="button" class="fixed-row" id="cash-fixed-familia" style="width:100%;text-align:left;">
                <div class="tx-left">
                  <div class="tx-emoji">${escapeHtml(familiaCat.emoji)}</div>
                  <div class="tx-meta">
                    <div class="tx-title">${escapeHtml(familiaCat.name)}</div>
                    <div class="tx-sub tabular-nums">${formatMoney(familiaAmount, 'DOP')}</div>
                  </div>
                </div>
                <span class="fixed-check-btn">Autoregistrar</span>
              </button>
            </div>
          ` : ''}

          <div class="field">
            <span class="cat-group-label">${isEdit ? 'Monto en pesos' : 'Otros'}</span>
            <div class="amount-hero-wrap">
              <span style="font-size:18px;font-weight:700;color:var(--text-secondary);">RD$</span>
              <input id="cash-amount" class="amount-hero-input tabular-nums" type="number" inputmode="decimal" step="0.01" min="0.01" value="${escapeHtml(amount)}" placeholder="0.00" required />
            </div>
          </div>

          <div class="field">
            <label class="field-label" for="cash-concept">Concepto</label>
            <input id="cash-concept" class="input" type="text" value="${escapeHtml(concept)}" placeholder="Ej. Taxi, colmado, regalo…" maxlength="80" />
          </div>

          <div class="field">
            <label class="field-label" for="cash-date">Fecha</label>
            <input id="cash-date" class="input" type="date" value="${escapeHtml(date)}" required />
          </div>

          <p class="error-text" id="cash-error" hidden></p>

          <button type="submit" class="btn btn-primary btn-block">
            ${isEdit ? 'Guardar cambios' : 'Registrar Gasto'}
          </button>

          ${isEdit ? `
            <button type="button" class="btn btn-danger btn-block" id="cash-delete">
              ${icons.trash(16)} Eliminar movimiento
            </button>
          ` : ''}
        </form>
      </div>
    `;

    const close = () => { host.innerHTML = ''; };
    host.querySelector('#cash-close').addEventListener('click', close);
    host.querySelector('#cash-backdrop').addEventListener('click', (e) => {
      if (e.target.id === 'cash-backdrop') close();
    });

    const fixedBtn = host.querySelector('#cash-fixed-familia');
    if (fixedBtn) {
      fixedBtn.addEventListener('click', async () => {
        const finalDate = host.querySelector('#cash-date').value || toLocalDateKey();
        await store.addTransaction(
          {
            type: 'expense',
            account: 'cash',
            currency: 'DOP',
            amount: familiaAmount,
            categoryId: familiaCat.id,
            date: finalDate,
            note: familiaCat.name,
          },
          {
            toastMessage: `Registrado: ${familiaCat.emoji} ${familiaCat.name} (${formatMoney(familiaAmount, 'DOP')})`,
            allowUndo: true,
          }
        );
        close();
      });
    }

    const delBtn = host.querySelector('#cash-delete');
    if (delBtn) {
      delBtn.addEventListener('click', async () => {
        await store.deleteTransaction(existing.id);
        close();
      });
    }

    host.querySelector('#cash-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const numAmt = Number(host.querySelector('#cash-amount').value);
      const finalConcept = host.querySelector('#cash-concept').value.trim();
      const finalDate = host.querySelector('#cash-date').value || toLocalDateKey();
      const errEl = host.querySelector('#cash-error');

      if (!(numAmt > 0)) {
        errEl.textContent = 'Ingresa un monto mayor a 0.';
        errEl.hidden = false;
        return;
      }

      if (isEdit) {
        await store.updateTransaction({
          ...existing,
          account: 'cash',
          currency: 'DOP',
          amount: round2(numAmt),
          date: finalDate,
          note: finalConcept || existing.note || 'Otros',
        });
      } else {
        await store.addTransaction(
          {
            type: 'expense',
            account: 'cash',
            currency: 'DOP',
            amount: round2(numAmt),
            categoryId: 'cat-otros-efectivo',
            date: finalDate,
            note: finalConcept || 'Otros',
          },
          {
            toastMessage: 'Gasto en efectivo registrado',
            allowUndo: true,
          }
        );
      }
      close();
    });
  };

  render();
}
