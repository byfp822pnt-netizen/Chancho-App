import { computeBalances, computeMonthlyPlan } from '../../lib/calculations.js';
import { icons } from '../../lib/icons.js';
import { escapeHtml, formatMoney, round2, toLocalDateKey } from '../../lib/formatters.js';

export function openTransactionSheet(store, options = {}) {
  const host = document.getElementById('modal-host');
  const existing = options.transaction || null;
  const isEdit = Boolean(existing);
  const allowCustomFixed = Boolean(options.allowCustomFixed);
  const { settings, categories, transactions } = store.state;
  const balances = computeBalances(transactions, settings);
  const rate = settings.exchangeRate || 60;

  const mode = existing
    ? existing.type === 'card_payment'
      ? 'card_payment'
      : existing.type
    : options.initialMode === 'card_payment'
      ? 'card_payment'
      : 'expense';

  // Credit Card Expense fields (always independent from Efectivo)
  let amount = existing && existing.amount
    ? String(existing.amount)
    : options.initialAmount || '';
  let currency = existing && existing.currency
    ? existing.currency
    : options.initialCurrency || 'DOP';
  const fixedAccount = existing && existing.account ? existing.account : 'credit_card';
  let categoryId = existing && existing.categoryId
    ? existing.categoryId
    : options.initialCategoryId || '';
  let date = existing && existing.date ? existing.date : toLocalDateKey();
  let note = existing && existing.note
    ? existing.note
    : (!isEdit && categoryId === 'cat-transporte' ? 'Uber' : '');

  // Card payment fields
  let cardCurrency = existing && existing.cardCurrency
    ? existing.cardCurrency
    : (balances.cardDebtUSD > 0 && balances.cardDebtDOP <= 0 ? 'USD' : 'DOP');
  let cardAmount = existing && existing.cardAmount ? String(existing.cardAmount) : '';
  let deductFromCash = existing ? Boolean(existing.deductFromCash) : true;
  let cashCurrency = existing && existing.cashCurrency ? existing.cashCurrency : cardCurrency;
  let cashAmount = existing && existing.cashAmount ? String(existing.cashAmount) : '';

  const ensureCategory = () => {
    const type = mode === 'income' ? 'income' : 'expense';
    const filtered = categories.filter((c) => c.type === type);
    if (!filtered.some((c) => c.id === categoryId)) {
      const fallback = filtered.find((c) => !c.isFixed) || filtered[0];
      categoryId = fallback ? fallback.id : '';
    }
    return filtered;
  };

  const suggestCashAmount = (cAmt, cCurr, pCurr) => {
    const n = Number(cAmt);
    if (!(n > 0)) return '';
    if (cCurr === pCurr) return String(round2(n));
    if (cCurr === 'USD' && pCurr === 'DOP') return String(round2(n * rate));
    return String(round2(n / rate));
  };

  const renderCategoryGrid2 = (list, subLabelFn = null) => list.map((cat) => {
    const sub = subLabelFn ? subLabelFn(cat) : '';
    return `
      <button type="button" class="cat-pill ${categoryId === cat.id ? 'active' : ''}" data-cat="${escapeHtml(cat.id)}">
        <span>${escapeHtml(cat.emoji)}</span>
        <span>${escapeHtml(cat.name)}</span>
        ${sub ? `<span class="cat-pill-sub tabular-nums">${escapeHtml(sub)}</span>` : ''}
      </button>
    `;
  }).join('');

  const renderFixedAutoButtons = (list) => list.map((cat) => {
    const amtLabel = formatMoney(cat.expectedAmount, cat.expectedCurrency || 'DOP');
    return `
      <button type="button" class="cat-pill ${categoryId === cat.id ? 'active' : ''}" data-fixed-auto="${escapeHtml(cat.id)}">
        <span>${escapeHtml(cat.emoji)}</span>
        <span>${escapeHtml(cat.name)}</span>
        <span class="cat-pill-sub tabular-nums">${escapeHtml(amtLabel)}</span>
      </button>
    `;
  }).join('');

  const renderCumulativePreviewHtml = (selectedCat, monthPlan) => {
    if (!selectedCat || !selectedCat.isCumulative) return '';
    const item = monthPlan.fixedItems.find((f) => f.category.id === selectedCat.id);
    if (!item) return '';

    const enteredNum = Number(amount) || 0;
    const enteredDOP = currency === 'USD' ? round2(enteredNum * rate) : round2(enteredNum);
    const projectedSpent = round2(item.spentDOP + (isEdit ? 0 : enteredDOP));
    const projectedRemaining = round2(item.expectedDOP - projectedSpent);
    const pct = item.expectedDOP > 0 ? Math.min(100, Math.max(0, (projectedSpent / item.expectedDOP) * 100)) : 0;
    const fillCls = projectedRemaining < 0 ? 'exceeded' : pct >= 80 ? 'warning' : '';

    return `
      <div class="cumulative-box" id="tx-cumulative-box">
        <div class="cumulative-box-row tabular-nums">
          <span>Acumulado ${escapeHtml(selectedCat.name)}</span>
          <strong>${formatMoney(item.spentDOP, 'DOP')} / ${formatMoney(item.expectedDOP, 'DOP')}</strong>
        </div>
        <div class="progress-track">
          <div class="progress-fill ${fillCls}" id="tx-cum-fill" style="width:${pct}%"></div>
        </div>
        <div class="cumulative-box-row tabular-nums" id="tx-cum-preview" style="font-size:11px;color:var(--text-muted);">
          ${enteredNum > 0 && !isEdit
            ? projectedRemaining >= 0
              ? `<span>Con este gasto: ${formatMoney(projectedSpent, 'DOP')}</span><span>Quedarían ${formatMoney(projectedRemaining, 'DOP')}</span>`
              : `<span class="text-danger">Con este gasto: ${formatMoney(projectedSpent, 'DOP')}</span><span class="text-danger">Excede por ${formatMoney(Math.abs(projectedRemaining), 'DOP')}</span>`
            : item.pendingDOP > 0
              ? `<span>Te quedan disponibles</span><span>${formatMoney(item.pendingDOP, 'DOP')}</span>`
              : `<span>Presupuesto del mes cubierto</span><span>✓</span>`}
        </div>
      </div>
    `;
  };

  const render = () => {
    const availCats = ensureCategory();
    const monthKey = (date || toLocalDateKey()).slice(0, 7);
    const monthPlan = computeMonthlyPlan(transactions, categories, settings, monthKey);

    // Exclude Aporte Familiar (cash) and cumulative fixed from 1-tap auto-register
    const exactCardFixedCats = availCats.filter(
      (c) => c.isFixed && !c.isCumulative && c.defaultAccount === 'credit_card'
    );
    const cumulativeCats = availCats.filter(
      (c) => c.isFixed && c.isCumulative
    );
    const discretionaryCats = availCats.filter((c) => !c.isFixed);
    const selectedCat = availCats.find((c) => c.id === categoryId);
    const debtInCurr = cardCurrency === 'USD' ? balances.cardDebtUSD : balances.cardDebtDOP;

    const cumulativeSubLabel = (cat) => {
      const item = monthPlan.fixedItems.find((f) => f.category.id === cat.id);
      if (!item) return '';
      return item.pendingDOP > 0 ? `Queda ${formatMoney(item.pendingDOP, 'DOP')}` : '✓ Cubierto';
    };

    const sheetTitle = isEdit
      ? 'Editar movimiento'
      : mode === 'card_payment'
        ? 'Pagar tarjeta'
        : 'Registrar gasto en tarjeta';

    host.innerHTML = `
      <div class="modal-backdrop" id="tx-backdrop">
        <form class="sheet" id="tx-form" novalidate>
          <div class="sheet-handle"></div>
          <div class="sheet-header">
            <h3 class="sheet-title">${sheetTitle}</h3>
            <button type="button" class="icon-btn" id="tx-close" aria-label="Cerrar">${icons.close(18)}</button>
          </div>

          ${mode === 'card_payment' ? `
            <div class="sub-balance-box">
              <div class="sub-balance-label">Deuda actual en tarjeta</div>
              <div class="sub-balance-value tabular-nums" style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:4px;">
                <span>${formatMoney(balances.cardDebtDOP, 'DOP')} · ${formatMoney(balances.cardDebtUSD, 'USD')}</span>
                ${debtInCurr > 0 ? `<button type="button" class="section-link" id="pay-full-btn">Pagar todo</button>` : ''}
              </div>
            </div>

            <div class="field">
              <span class="field-label">Saldo de tarjeta a abonar</span>
              <div class="amount-hero-wrap">
                <input id="tx-card-amount" class="amount-hero-input tabular-nums" type="number" inputmode="decimal" step="0.01" min="0.01" value="${escapeHtml(cardAmount)}" placeholder="0.00" required />
                <div class="currency-toggle">
                  <button type="button" class="currency-opt ${cardCurrency === 'DOP' ? 'active' : ''}" data-card-curr="DOP">RD$</button>
                  <button type="button" class="currency-opt ${cardCurrency === 'USD' ? 'active' : ''}" data-card-curr="USD">US$</button>
                </div>
              </div>
            </div>

            <label class="toggle-row">
              <span>Descontar de Transferencia / Efectivo</span>
              <input id="tx-deduct-cash" type="checkbox" ${deductFromCash ? 'checked' : ''} style="width:20px;height:20px;accent-color:var(--accent);" />
            </label>

            ${deductFromCash ? `
              <div class="field">
                <span class="field-label">Pagado con</span>
                <div class="amount-hero-wrap">
                  <input id="tx-cash-amount" class="amount-hero-input tabular-nums" type="number" inputmode="decimal" step="0.01" min="0.01" value="${escapeHtml(cashAmount)}" placeholder="0.00" required />
                  <div class="currency-toggle">
                    <button type="button" class="currency-opt ${cashCurrency === 'DOP' ? 'active' : ''}" data-cash-curr="DOP">RD$</button>
                    <button type="button" class="currency-opt ${cashCurrency === 'USD' ? 'active' : ''}" data-cash-curr="USD">US$</button>
                  </div>
                </div>
                ${cardCurrency !== cashCurrency ? `<p class="hint-text">Conversión sugerida a tasa ${rate}. Puedes ajustar el monto exacto.</p>` : ''}
              </div>
            ` : `
              <p class="hint-text">Pago externo: reduce la deuda de tu tarjeta sin descontar de tus cuentas ni duplicar gastos.</p>
            `}
          ` : `
            ${!isEdit && !allowCustomFixed && mode === 'expense' && exactCardFixedCats.length > 0 ? `
              <div class="field">
                <span class="cat-group-label">Gastos fijos · toca para autoregistrar</span>
                <div class="category-grid">${renderFixedAutoButtons(exactCardFixedCats)}</div>
              </div>
            ` : ''}

            ${cumulativeCats.length > 0 ? `
              <div class="field">
                <span class="cat-group-label">Fijos acumulativos · monto variable</span>
                <div class="category-grid">${renderCategoryGrid2(cumulativeCats, cumulativeSubLabel)}</div>
              </div>
            ` : ''}

            ${renderCumulativePreviewHtml(selectedCat, monthPlan)}

            <div class="field">
              <span class="cat-group-label">Libres e Imprevistos</span>
              <div class="category-grid-2">${renderCategoryGrid2(discretionaryCats)}</div>
            </div>

            <div class="field">
              <span class="cat-group-label">Monto</span>
              <div class="amount-hero-wrap">
                <input id="tx-amount" class="amount-hero-input tabular-nums" type="number" inputmode="decimal" step="0.01" min="0.01" value="${escapeHtml(amount)}" placeholder="0.00" required />
                <div class="currency-toggle">
                  <button type="button" class="currency-opt ${currency === 'DOP' ? 'active' : ''}" data-curr="DOP">RD$</button>
                  <button type="button" class="currency-opt ${currency === 'USD' ? 'active' : ''}" data-curr="USD">US$</button>
                </div>
              </div>
            </div>
          `}

          <div class="field-grid-2">
            <div class="field">
              <label class="field-label" for="tx-date">Fecha</label>
              <input id="tx-date" class="input" type="date" value="${escapeHtml(date)}" required />
            </div>
            <div class="field">
              <label class="field-label" for="tx-note">Concepto</label>
              <input id="tx-note" class="input" type="text" value="${escapeHtml(note)}" placeholder="Ej. Uber, cena, café…" maxlength="80" />
            </div>
          </div>

          <p class="error-text" id="tx-error" hidden></p>

          <button type="submit" class="btn btn-primary btn-block">
            ${isEdit ? 'Guardar cambios' : mode === 'card_payment' ? 'Registrar pago' : 'Registrar Gasto'}
          </button>

          ${isEdit ? `
            <button type="button" class="btn btn-danger btn-block" id="tx-delete">
              ${icons.trash(16)} Eliminar movimiento
            </button>
          ` : ''}
        </form>
      </div>
    `;

    const close = () => { host.innerHTML = ''; };
    host.querySelector('#tx-close').addEventListener('click', close);
    host.querySelector('#tx-backdrop').addEventListener('click', (e) => {
      if (e.target.id === 'tx-backdrop') close();
    });

    const syncInputs = () => {
      const dEl = host.querySelector('#tx-date');
      const nEl = host.querySelector('#tx-note');
      if (dEl) date = dEl.value;
      if (nEl) note = nEl.value;

      if (mode === 'card_payment') {
        const ca = host.querySelector('#tx-card-amount');
        const pa = host.querySelector('#tx-cash-amount');
        const dc = host.querySelector('#tx-deduct-cash');
        if (ca) cardAmount = ca.value;
        if (pa) cashAmount = pa.value;
        if (dc) deductFromCash = dc.checked;
      } else {
        const aEl = host.querySelector('#tx-amount');
        if (aEl) amount = aEl.value;
      }
    };

    // Live update cumulative preview when typing amount
    const amountInput = host.querySelector('#tx-amount');
    if (amountInput && selectedCat && selectedCat.isCumulative) {
      amountInput.addEventListener('input', () => {
        amount = amountInput.value;
        const box = host.querySelector('#tx-cumulative-box');
        if (box) {
          const temp = document.createElement('div');
          temp.innerHTML = renderCumulativePreviewHtml(selectedCat, monthPlan);
          if (temp.firstElementChild) box.replaceWith(temp.firstElementChild);
        }
      });
    }

    host.querySelectorAll('[data-curr]').forEach((b) => {
      b.addEventListener('click', () => {
        syncInputs();
        currency = b.dataset.curr;
        render();
      });
    });

    // 1-tap auto-register for exact-amount fixed card expenses
    host.querySelectorAll('[data-fixed-auto]').forEach((b) => {
      b.addEventListener('click', async () => {
        syncInputs();
        const cat = categories.find((c) => c.id === b.dataset.fixedAuto);
        if (!cat) return;
        const fixedAmt = round2(Number(cat.expectedAmount) || 0);
        if (!(fixedAmt > 0)) return;
        const fixedCurr = cat.expectedCurrency === 'USD' ? 'USD' : 'DOP';
        const finalDate = date || toLocalDateKey();

        await store.addTransaction(
          {
            type: 'expense',
            account: 'credit_card',
            currency: fixedCurr,
            amount: fixedAmt,
            categoryId: cat.id,
            date: finalDate,
            note: note.trim() || cat.name,
          },
          {
            toastMessage: `Registrado: ${cat.emoji} ${cat.name} (${formatMoney(fixedAmt, fixedCurr)})`,
            allowUndo: true,
          }
        );
        close();
      });
    });

    host.querySelectorAll('[data-cat]').forEach((b) => {
      b.addEventListener('click', () => {
        syncInputs();
        categoryId = b.dataset.cat;
        if (!isEdit) {
          const picked = categories.find((c) => c.id === categoryId);
          if (picked && picked.expectedCurrency) {
            currency = picked.expectedCurrency;
          }
          if (categoryId === 'cat-transporte' && note.trim() === '') {
            note = 'Uber';
          } else if (categoryId !== 'cat-transporte' && note.trim() === 'Uber') {
            note = '';
          }
        }
        render();
      });
    });

    host.querySelectorAll('[data-card-curr]').forEach((b) => {
      b.addEventListener('click', () => {
        syncInputs();
        cardCurrency = b.dataset.cardCurr;
        cashAmount = suggestCashAmount(cardAmount, cardCurrency, cashCurrency);
        render();
      });
    });

    host.querySelectorAll('[data-cash-curr]').forEach((b) => {
      b.addEventListener('click', () => {
        syncInputs();
        cashCurrency = b.dataset.cashCurr;
        cashAmount = suggestCashAmount(cardAmount, cardCurrency, cashCurrency);
        render();
      });
    });

    const deductCheckbox = host.querySelector('#tx-deduct-cash');
    if (deductCheckbox) {
      deductCheckbox.addEventListener('change', () => {
        syncInputs();
        deductFromCash = deductCheckbox.checked;
        if (deductFromCash && !cashAmount) {
          cashAmount = suggestCashAmount(cardAmount, cardCurrency, cashCurrency);
        }
        render();
      });
    }

    const cardAmtInput = host.querySelector('#tx-card-amount');
    const cashAmtInput = host.querySelector('#tx-cash-amount');
    if (cardAmtInput && cashAmtInput) {
      cardAmtInput.addEventListener('input', () => {
        cashAmtInput.value = suggestCashAmount(cardAmtInput.value, cardCurrency, cashCurrency);
      });
    }

    const payFullBtn = host.querySelector('#pay-full-btn');
    if (payFullBtn) {
      payFullBtn.addEventListener('click', () => {
        cardAmount = String(round2(debtInCurr));
        cashAmount = suggestCashAmount(cardAmount, cardCurrency, cashCurrency);
        render();
      });
    }

    const delBtn = host.querySelector('#tx-delete');
    if (delBtn) {
      delBtn.addEventListener('click', async () => {
        await store.deleteTransaction(existing.id);
        close();
      });
    }

    host.querySelector('#tx-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      syncInputs();
      const errEl = host.querySelector('#tx-error');
      const finalDate = date || toLocalDateKey();

      if (mode === 'card_payment') {
        const cAmt = Number(cardAmount);
        if (!(cAmt > 0)) {
          errEl.textContent = 'Ingresa un monto a pagar mayor a 0.';
          errEl.hidden = false;
          return;
        }
        const pAmt = deductFromCash ? Number(cashAmount) : 0;
        if (deductFromCash && !(pAmt > 0)) {
          errEl.textContent = 'Ingresa el monto descontado.';
          errEl.hidden = false;
          return;
        }

        const payload = {
          type: 'card_payment',
          cardCurrency,
          cardAmount: round2(cAmt),
          deductFromCash,
          cashCurrency: deductFromCash ? cashCurrency : undefined,
          cashAmount: deductFromCash ? round2(pAmt) : undefined,
          exchangeRateUsed: rate,
          date: finalDate,
          note: note.trim() || 'Pago de tarjeta',
        };

        if (isEdit) {
          await store.updateTransaction({ ...existing, ...payload });
        } else {
          await store.addTransaction(payload, { toastMessage: 'Pago de tarjeta registrado', allowUndo: true });
        }
        close();
        return;
      }

      const numAmt = Number(amount);
      if (!(numAmt > 0)) {
        errEl.textContent = 'Ingresa un monto mayor a 0.';
        errEl.hidden = false;
        return;
      }

      const finalNote = note.trim() || (!isEdit && categoryId === 'cat-transporte' ? 'Uber' : '');
      const payload = {
        type: mode,
        account: fixedAccount,
        currency,
        amount: round2(numAmt),
        categoryId,
        date: finalDate,
        note: finalNote,
      };

      if (isEdit) {
        await store.updateTransaction({ ...existing, ...payload });
      } else {
        await store.addTransaction(payload, {
          toastMessage: 'Gasto registrado en tarjeta',
          allowUndo: true,
        });
      }
      close();
    });
  };

  render();
}
