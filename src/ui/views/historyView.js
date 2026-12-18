import {
  computeCardCycleSummary,
  computeCashMonthSummary,
  partitionTransactionsByAccount,
} from '../../lib/calculations.js';
import {
  escapeHtml,
  formatGroupDateLabel,
  formatMoney,
  formatMonthLabel,
} from '../../lib/formatters.js';
import { icons } from '../../lib/icons.js';
import { openCashExpenseSheet } from '../modals/cashExpenseSheet.js';
import { openTransactionSheet } from '../modals/transactionSheet.js';
import { renderTransactionRow } from '../txItemRenderer.js';

function renderCardLimitBlock(cardSummary) {
  const clampedW = Math.min(100, Math.max(0, cardSummary.pct));
  const fillCls = cardSummary.alertLevel === 'exceeded' || cardSummary.alertLevel === 'danger'
    ? 'exceeded'
    : cardSummary.alertLevel === 'warning'
      ? 'warning'
      : '';

  const alertHtml = cardSummary.alertLevel !== 'ok'
    ? `
      <div class="limit-alert ${cardSummary.alertLevel === 'warning' ? 'warning' : 'danger'}" role="status">
        ${icons.alert(16)}
        <span>${escapeHtml(cardSummary.alertMessage)}</span>
      </div>
    `
    : '';

  return `
    <div class="limit-bar-item" style="margin-bottom:12px;">
      <div class="limit-bar-meta tabular-nums">
        <span class="limit-bar-title">Límite: ${formatMoney(cardSummary.limitDOP, 'DOP')} · ${cardSummary.pct.toFixed(0)}%</span>
        <span class="limit-bar-avail">${cardSummary.remainingDOP >= 0
          ? `Quedan ${formatMoney(cardSummary.remainingDOP, 'DOP')}`
          : `Excedido +${formatMoney(Math.abs(cardSummary.remainingDOP), 'DOP')}`}</span>
      </div>
      <div class="progress-track">
        <div class="progress-fill ${fillCls}" style="width:${clampedW}%"></div>
      </div>
      ${alertHtml}
    </div>
  `;
}

function renderCardSpendingBreakdown(cardSummary) {
  const total = cardSummary.totalDOP > 0 ? cardSummary.totalDOP : 0;
  const fW = total > 0 ? (cardSummary.fixedDOP / total) * 100 : 0;
  const lW = total > 0 ? (cardSummary.libresDOP / total) * 100 : 0;
  const iW = total > 0 ? Math.max(0, 100 - fW - lW) : 0;

  return `
    <section class="card" aria-label="Desglose de gastos en tarjeta">
      <div class="card-header-row" style="margin-bottom:10px;">
        <span class="section-title">¿En qué se ha gastado?</span>
        <span class="tabular-nums" style="font-size:13px;font-weight:700;">${formatMoney(cardSummary.totalDOP, 'DOP')}</span>
      </div>

      <div class="spend-bar" aria-label="Distribución entre Fijos, Libres e Imprevistos">
        <div class="spend-seg-fixed" style="width:${fW}%"></div>
        <div class="spend-seg-libres" style="width:${lW}%"></div>
        <div class="spend-seg-imprevistos" style="width:${iW}%"></div>
      </div>

      <div class="budget-breakdown-list tabular-nums" style="border-top:none;padding-top:10px;">
        <div class="budget-breakdown-row">
          <span style="display:inline-flex;align-items:center;gap:6px;">
            <i class="legend-dot is-fixed"></i>Gastos Fijos (${cardSummary.fixedPct.toFixed(0)}%)
          </span>
          <strong>${formatMoney(cardSummary.fixedDOP, 'DOP')}</strong>
        </div>
        <div class="budget-breakdown-row">
          <span style="display:inline-flex;align-items:center;gap:6px;">
            <i class="legend-dot is-libres"></i>Libres (${cardSummary.libresPct.toFixed(0)}%)
          </span>
          <strong>${formatMoney(cardSummary.libresDOP, 'DOP')}</strong>
        </div>
        <div class="budget-breakdown-row">
          <span style="display:inline-flex;align-items:center;gap:6px;">
            <i class="legend-dot is-imprevistos"></i>Imprevistos (${cardSummary.imprevistosPct.toFixed(0)}%)
          </span>
          <strong>${formatMoney(cardSummary.imprevistosDOP, 'DOP')}</strong>
        </div>
      </div>
    </section>
  `;
}

function renderPendingStrip(pendingList, labelText, doneText) {
  if (!pendingList || pendingList.length === 0) {
    return `
      <div class="pending-strip">
        <span class="pending-done-pill">✓ ${escapeHtml(doneText)}</span>
      </div>
    `;
  }

  return `
    <div class="pending-strip" aria-label="${escapeHtml(labelText)}">
      <span class="pending-strip-label">${escapeHtml(labelText)}</span>
      <div class="pending-chips">
        ${pendingList.map((cat) => `
          <button type="button" class="pending-chip" data-quick-fixed="${escapeHtml(cat.id)}">
            <span>${escapeHtml(cat.emoji)}</span>
            <span>${escapeHtml(cat.name)}</span>
          </button>
        `).join('')}
      </div>
    </div>
  `;
}

function renderGroupedList(items, categories, rate, emptyTitle, emptySub) {
  if (items.length === 0) {
    return `
      <div class="empty-state" style="padding:20px 14px;">
        <p class="empty-state-title" style="font-size:14px;">${escapeHtml(emptyTitle)}</p>
        <p class="empty-state-sub">${escapeHtml(emptySub)}</p>
      </div>
    `;
  }

  const groups = new Map();
  for (const tx of items) {
    if (!groups.has(tx.date)) groups.set(tx.date, []);
    groups.get(tx.date).push(tx);
  }

  return `
    <div class="tx-list">
      ${Array.from(groups.entries()).map(([dateKey, dayItems]) => `
        <div class="date-group-label">${escapeHtml(formatGroupDateLabel(dateKey))}</div>
        ${dayItems.map((tx) => renderTransactionRow(tx, categories, rate)).join('')}
      `).join('')}
    </div>
  `;
}

export function renderHistoryView(container, store, accountMode = 'credit_card') {
  const { settings, categories, transactions, activeMonth } = store.state;
  const rate = settings.exchangeRate || 60;
  const isCard = accountMode === 'credit_card';

  const periodFiltered = transactions.filter((tx) => {
    if (!tx.date.startsWith(activeMonth)) return false;
    if (isCard && tx.cycleClosed) return false;
    return true;
  });

  const { creditCard, cash } = partitionTransactionsByAccount(periodFiltered, rate);
  const activeBucket = isCard ? creditCard : cash;
  const cardSummary = isCard ? computeCardCycleSummary(transactions, categories, settings) : null;
  const cashSummary = !isCard ? computeCashMonthSummary(transactions, settings, activeMonth, categories) : null;

  container.innerHTML = `
    <header class="top-header">
      <div>
        <h1 class="brand-title">${isCard ? 'Tarjeta de Crédito' : 'Efectivo'}</h1>
        <p class="brand-subtitle">${activeBucket.count} registro${activeBucket.count === 1 ? '' : 's'} · ${escapeHtml(formatMonthLabel(activeMonth))}</p>
      </div>
    </header>

    ${isCard ? `
      <section class="card card-hero-credit" aria-label="Resumen Tarjeta de Crédito">
        <div class="card-header-row" style="margin-bottom:6px;">
          <span class="card-label">
            <span class="card-label-icon rose">${icons.card(16)}</span>
            Consumo del ciclo
          </span>
        </div>
        <div class="hero-amount tabular-nums" style="margin-bottom:8px;">
          ${formatMoney(creditCard.spentTotalDOP, 'DOP')}<span class="hero-caption">${creditCard.spentUSD > 0 ? `inc. ${formatMoney(creditCard.spentUSD, 'USD')}` : ''}</span>
        </div>

        ${renderCardLimitBlock(cardSummary)}
        ${renderPendingStrip(cardSummary.pendingExactFixed, 'Pendientes del ciclo', 'Fijos del ciclo cubiertos')}

        <div style="display:flex;flex-direction:column;gap:8px;margin-top:16px;">
          <button type="button" class="btn btn-primary btn-block" id="hist-add-tx">+ Registrar Gasto</button>
          <button type="button" class="btn btn-secondary btn-block" id="hist-close-cycle">Cerrar Ciclo</button>
        </div>
      </section>

      ${renderCardSpendingBreakdown(cardSummary)}
    ` : `
      <section class="card card-hero-cash" aria-label="Resumen Efectivo">
        <div class="card-header-row" style="margin-bottom:6px;">
          <span class="card-label">
            <span class="card-label-icon">${icons.banknote(16)}</span>
            Gasto del mes
          </span>
        </div>
        <div class="hero-amount tabular-nums" style="margin-bottom:8px;">
          ${formatMoney(cash.spentTotalDOP, 'DOP')}
        </div>
        ${renderCardLimitBlock(cashSummary)}
        ${renderPendingStrip(cashSummary.pendingExactFixed, 'Pendiente del mes', 'Aporte Familiar cubierto')}
        <div style="display:flex;flex-direction:column;gap:8px;margin-top:16px;">
          <button type="button" class="btn btn-primary btn-block" id="hist-add-tx">+ Registrar Gasto</button>
          <button type="button" class="btn btn-danger btn-block" id="hist-reset-cash">Restablecer</button>
        </div>
      </section>
    `}

    <section class="section-block">
      ${renderGroupedList(
        activeBucket.items,
        categories,
        rate,
        isCard ? 'Sin movimientos en tarjeta' : 'Sin movimientos en efectivo',
        isCard
          ? 'Los consumos con tarjeta aparecen aquí separados de tu efectivo.'
          : 'Los pagos por transferencia o efectivo aparecen aquí.'
      )}
    </section>
  `;

  container.querySelector('#hist-add-tx').addEventListener('click', () => {
    if (isCard) {
      openTransactionSheet(store, { initialMode: 'expense', initialAccount: 'credit_card' });
    } else {
      openCashExpenseSheet(store);
    }
  });

  const closeCycleBtn = container.querySelector('#hist-close-cycle');
  if (closeCycleBtn) {
    closeCycleBtn.addEventListener('click', async () => {
      if (creditCard.spentTotalDOP <= 0) {
        store.showToast('No hay consumos en tarjeta para cerrar ciclo');
        return;
      }
      if (window.confirm(`¿Cerrar ciclo de Tarjeta de Crédito por ${formatMoney(creditCard.spentTotalDOP, 'DOP')} y transportarlo al Resumen?`)) {
        await store.closeCreditCardCycle();
      }
    });
  }

  const resetCashBtn = container.querySelector('#hist-reset-cash');
  if (resetCashBtn) {
    resetCashBtn.addEventListener('click', async () => {
      if (cash.count <= 0) {
        store.showToast('No hay gastos en efectivo para restablecer');
        return;
      }
      if (window.confirm('¿Restablecer todos los gastos en efectivo del mes?')) {
        await store.resetCashExpenses();
      }
    });
  }

  container.querySelectorAll('[data-quick-fixed]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const summary = isCard ? cardSummary : cashSummary;
      const cat = summary.pendingExactFixed.find((c) => c.id === btn.dataset.quickFixed);
      if (!cat) return;
      const amt = Number(cat.expectedAmount) || 0;
      const curr = cat.expectedCurrency === 'USD' ? 'USD' : 'DOP';
      await store.coverFixedCategory(
        {
          category: cat,
          expectedAmount: amt,
          expectedCurrency: curr,
          pendingNative: amt,
        },
        activeMonth
      );
    });
  });

  container.querySelectorAll('[data-tx-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tx = transactions.find((t) => t.id === btn.dataset.txId);
      if (!tx) return;
      if (tx.type === 'currency_exchange') {
        if (window.confirm('¿Eliminar este cambio de divisa?')) {
          store.deleteTransaction(tx.id);
        }
      } else if (!isCard && tx.type === 'expense') {
        openCashExpenseSheet(store, { transaction: tx });
      } else {
        openTransactionSheet(store, { transaction: tx });
      }
    });
  });
}
