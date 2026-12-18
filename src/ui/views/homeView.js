import {
  computeBalances,
  computeCardCycleSummary,
  computeCashMonthSummary,
  computeMonthlyPlan,
  partitionTransactionsByAccount,
} from '../../lib/calculations.js';
import {
  escapeHtml,
  formatCompactRate,
  formatMoney,
  formatMonthLabel,
} from '../../lib/formatters.js';
import { icons } from '../../lib/icons.js';
import { openExtraIncomeSheet } from '../modals/extraIncomeSheet.js';
import { openQuickRateModal } from '../modals/quickRateModal.js';

function renderHomePendingStrip(pendingList, labelText, doneText) {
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
          <button type="button" class="pending-chip" data-home-quick-fixed="${escapeHtml(cat.id)}">
            <span>${escapeHtml(cat.emoji)}</span>
            <span>${escapeHtml(cat.name)}</span>
          </button>
        `).join('')}
      </div>
    </div>
  `;
}

export function renderHomeView(container, store) {
  const { settings, categories, transactions, activeMonth } = store.state;
  const balances = computeBalances(transactions, settings);
  const plan = computeMonthlyPlan(transactions, categories, settings, activeMonth);
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';

  const openCard = partitionTransactionsByAccount(
    transactions.filter((tx) => !tx.cycleClosed),
    balances.exchangeRate
  ).creditCard;
  const cardSummary = computeCardCycleSummary(transactions, categories, settings);
  const cardLimitClamped = Math.min(100, Math.max(0, cardSummary.pct));
  const cardFillCls = cardSummary.alertLevel === 'exceeded' || cardSummary.alertLevel === 'danger'
    ? 'exceeded'
    : cardSummary.alertLevel === 'warning'
      ? 'warning'
      : '';
  const totalCardBreakdown = cardSummary.totalDOP > 0 ? cardSummary.totalDOP : 0;
  const fW = totalCardBreakdown > 0 ? (cardSummary.fixedDOP / totalCardBreakdown) * 100 : 0;
  const lW = totalCardBreakdown > 0 ? (cardSummary.libresDOP / totalCardBreakdown) * 100 : 0;
  const iW = totalCardBreakdown > 0 ? Math.max(0, 100 - fW - lW) : 0;

  const monthCash = partitionTransactionsByAccount(
    transactions.filter((tx) => tx.date.startsWith(activeMonth)),
    balances.exchangeRate
  ).cash;
  const cashSummary = computeCashMonthSummary(transactions, settings, activeMonth, categories);
  const cashLimitClamped = Math.min(100, Math.max(0, cashSummary.pct));
  const cashFillCls = cashSummary.alertLevel === 'exceeded' || cashSummary.alertLevel === 'danger'
    ? 'exceeded'
    : cashSummary.alertLevel === 'warning'
      ? 'warning'
      : '';

  const savingsClass = plan.currentSavingsDOP < 0
    ? 'text-danger'
    : plan.currentSavingsDOP >= plan.savingsTargetDOP
      ? 'text-income'
      : 'text-warning';

  container.innerHTML = `
    <header class="top-header">
      <div class="brand-wrap">
        <div class="brand-dot" aria-label="Chancho">${icons.chanchoLogo(38)}</div>
        <div>
          <h1 class="brand-title">Resumen</h1>
          <p class="brand-subtitle">Chancho · ${escapeHtml(formatMonthLabel(activeMonth))}</p>
        </div>
      </div>
      <div class="header-actions">
        <button type="button" class="rate-pill tabular-nums" id="home-rate-btn" title="Cambiar tasa">
          US$1 = RD$${formatCompactRate(balances.exchangeRate)}
        </button>
        <button type="button" class="icon-btn" id="home-theme-btn" aria-label="Cambiar tema">
          ${isDark ? icons.sun(18) : icons.moon(18)}
        </button>
      </div>
    </header>

    <!-- Hero 1: Salario -> Ingresos Extra -> Gastos TC -> Gastos Efectivo -> Ahorro -->
    <section class="card card-hero-cash" aria-label="Resumen financiero">
      <div class="budget-breakdown-list tabular-nums" style="padding-top:0;border-top:none;gap:10px;">
        <div class="budget-breakdown-row" style="font-size:14px;">
          <span>Salario</span>
          <strong>${formatMoney(plan.salaryDOP, 'DOP')}</strong>
        </div>
        <div class="budget-breakdown-row" style="font-size:14px;">
          <span>Ingresos Extra</span>
          <span style="display:inline-flex;align-items:center;gap:8px;">
            <button type="button" class="mini-plus-btn" id="home-add-extra-btn" aria-label="Sumar ingreso extra">${icons.plus(14)}</button>
            <strong class="text-income">${formatMoney(plan.extraIncomeDOP, 'DOP')}</strong>
          </span>
        </div>
        <div class="budget-breakdown-row" style="font-size:14px;">
          <span>Gastos en Tarjeta de Crédito</span>
          <span class="text-expense">-${formatMoney(plan.closedCardCycleDOP, 'DOP')}</span>
        </div>
        <div class="budget-breakdown-row" style="font-size:14px;">
          <span>Gastos en Efectivo</span>
          <span class="text-expense">-${formatMoney(plan.monthTransferSpentTotalDOP, 'DOP')}</span>
        </div>
        <div class="budget-breakdown-row total" style="padding-top:12px;margin-top:2px;align-items:flex-start;">
          <strong style="font-size:24px;letter-spacing:-0.02em;">Ahorro</strong>
          <div style="text-align:right;">
            <strong class="${savingsClass}" style="font-size:24px;letter-spacing:-0.02em;">${formatMoney(plan.currentSavingsDOP, 'DOP')}</strong>
            <div style="font-size:11px;color:var(--text-muted);margin-top:2px;">Meta ${plan.savingsGoalPct}%: ${formatMoney(plan.savingsTargetDOP, 'DOP')}</div>
          </div>
        </div>
      </div>
    </section>

    <!-- Credit Card Open Cycle -->
    <section class="card card-hero-credit" aria-label="Tarjeta de Crédito ciclo en curso">
      <div class="card-header-row" style="margin-bottom:6px;">
        <span class="card-label">
          <span class="card-label-icon rose">${icons.card(16)}</span>
          Tarjeta de Crédito · Ciclo en curso
        </span>
        <button type="button" class="section-link" id="home-go-card-btn">Ver detalle</button>
      </div>
      <div class="hero-amount tabular-nums" style="margin-bottom:8px;">
        ${formatMoney(openCard.spentTotalDOP, 'DOP')}
      </div>

      <div class="limit-bar-item" style="margin-bottom:10px;">
        <div class="limit-bar-meta tabular-nums">
          <span class="limit-bar-title">Límite ${formatMoney(cardSummary.limitDOP, 'DOP')} · ${cardSummary.pct.toFixed(0)}%</span>
          <span class="limit-bar-avail">${cardSummary.remainingDOP >= 0
            ? `Quedan ${formatMoney(cardSummary.remainingDOP, 'DOP')}`
            : `Excedido +${formatMoney(Math.abs(cardSummary.remainingDOP), 'DOP')}`}</span>
        </div>
        <div class="progress-track">
          <div class="progress-fill ${cardFillCls}" style="width:${cardLimitClamped}%"></div>
        </div>
        ${cardSummary.alertLevel !== 'ok' ? `
          <div class="limit-alert ${cardSummary.alertLevel === 'warning' ? 'warning' : 'danger'}" role="status">
            ${icons.alert(16)}
            <span>${escapeHtml(cardSummary.alertMessage)}</span>
          </div>
        ` : ''}
      </div>

      <div class="sub-balances" style="margin-bottom:10px;">
        <div class="sub-balance-box">
          <div class="sub-balance-label">Consumido RD$</div>
          <div class="sub-balance-value tabular-nums">${formatMoney(openCard.spentDOP, 'DOP')}</div>
        </div>
        <div class="sub-balance-box">
          <div class="sub-balance-label">Consumido US$</div>
          <div class="sub-balance-value tabular-nums">${formatMoney(openCard.spentUSD, 'USD')}</div>
        </div>
      </div>

      <div>
        <div class="spend-bar" aria-label="Desglose Fijos, Libres e Imprevistos">
          <div class="spend-seg-fixed" style="width:${fW}%"></div>
          <div class="spend-seg-libres" style="width:${lW}%"></div>
          <div class="spend-seg-imprevistos" style="width:${iW}%"></div>
        </div>
        <div class="free-legend tabular-nums">
          <span><i class="legend-dot is-fixed"></i>Fijos: ${formatMoney(cardSummary.fixedDOP, 'DOP')}</span>
          <span><i class="legend-dot is-libres"></i>Libres: ${formatMoney(cardSummary.libresDOP, 'DOP')}</span>
          <span><i class="legend-dot is-imprevistos"></i>Imprevistos: ${formatMoney(cardSummary.imprevistosDOP, 'DOP')}</span>
        </div>
      </div>

      ${renderHomePendingStrip(cardSummary.pendingExactFixed, 'Pendientes del ciclo', 'Fijos del ciclo cubiertos')}
    </section>

    <!-- Cash Current Month -->
    <section class="card card-hero-cash" aria-label="Gastos en Efectivo mes en curso">
      <div class="card-header-row" style="margin-bottom:6px;">
        <span class="card-label">
          <span class="card-label-icon">${icons.banknote(16)}</span>
          Gastos en Efectivo · Mes en curso
        </span>
        <button type="button" class="section-link" id="home-go-cash-btn">Ver detalle</button>
      </div>
      <div class="hero-amount tabular-nums" style="margin-bottom:8px;">
        ${formatMoney(monthCash.spentTotalDOP, 'DOP')}
      </div>
      <div class="limit-bar-item">
        <div class="limit-bar-meta tabular-nums">
          <span class="limit-bar-title">Límite ${formatMoney(cashSummary.limitDOP, 'DOP')} · ${cashSummary.pct.toFixed(0)}%</span>
          <span class="limit-bar-avail">${cashSummary.remainingDOP >= 0
            ? `Quedan ${formatMoney(cashSummary.remainingDOP, 'DOP')}`
            : `Excedido +${formatMoney(Math.abs(cashSummary.remainingDOP), 'DOP')}`}</span>
        </div>
        <div class="progress-track">
          <div class="progress-fill ${cashFillCls}" style="width:${cashLimitClamped}%"></div>
        </div>
        ${cashSummary.alertLevel !== 'ok' ? `
          <div class="limit-alert ${cashSummary.alertLevel === 'warning' ? 'warning' : 'danger'}" role="status">
            ${icons.alert(16)}
            <span>${escapeHtml(cashSummary.alertMessage)}</span>
          </div>
        ` : ''}
      </div>

      ${renderHomePendingStrip(cashSummary.pendingExactFixed, 'Pendiente del mes', 'Aporte Familiar cubierto')}
    </section>

    <!-- End-of-month Reset -->
    <section class="card" style="display:flex;flex-direction:column;gap:8px;" aria-label="Restablecer mes">
      <button type="button" class="btn btn-danger btn-block" id="home-reset-month-btn">Restablecer</button>
      <p class="hint-text" style="text-align:center;">Úsalo al final de cada mes para reiniciar el resumen y los gastos en efectivo.</p>
    </section>
  `;

  container.querySelector('#home-rate-btn').addEventListener('click', () => openQuickRateModal(store));
  container.querySelector('#home-theme-btn').addEventListener('click', () => {
    store.updateSettings({ theme: isDark ? 'light' : 'dark' });
  });
  container.querySelector('#home-add-extra-btn').addEventListener('click', () => openExtraIncomeSheet(store));
  container.querySelector('#home-go-card-btn').addEventListener('click', () => store.setActiveTab('credit_card'));
  container.querySelector('#home-go-cash-btn').addEventListener('click', () => store.setActiveTab('cash'));
  container.querySelector('#home-reset-month-btn').addEventListener('click', () => {
    const host = document.getElementById('modal-host');
    if (!host) return;
    host.innerHTML = `
      <div class="modal-backdrop" id="confirm-reset-month-backdrop">
        <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="confirm-reset-month-title">
          <div class="sheet-handle"></div>
          <div class="sheet-header">
            <h3 class="sheet-title" id="confirm-reset-month-title">Restablecer mes</h3>
            <button type="button" class="icon-btn" id="confirm-reset-month-close" aria-label="Cerrar">${icons.close(18)}</button>
          </div>
          <p class="hint-text" style="font-size:14px;line-height:1.45;margin:4px 0 16px;">
            Se reiniciarán el resumen (ingresos extra y ciclos cerrados de tarjeta) y todos los gastos registrados en Efectivo. Los consumos abiertos en Tarjeta de Crédito se mantendrán.
          </p>
          <div style="display:flex;flex-direction:column;gap:8px;">
            <button type="button" class="btn btn-danger btn-block" id="confirm-reset-month-yes">Sí, restablecer</button>
            <button type="button" class="btn btn-secondary btn-block" id="confirm-reset-month-no">Cancelar</button>
          </div>
        </div>
      </div>
    `;
    const closeModal = () => {
      host.innerHTML = '';
    };
    host.querySelector('#confirm-reset-month-close').addEventListener('click', closeModal);
    host.querySelector('#confirm-reset-month-no').addEventListener('click', closeModal);
    host.querySelector('#confirm-reset-month-backdrop').addEventListener('click', (e) => {
      if (e.target.id === 'confirm-reset-month-backdrop') closeModal();
    });
    host.querySelector('#confirm-reset-month-yes').addEventListener('click', async () => {
      closeModal();
      await store.resetMonthlySummary();
    });
  });

  const allPending = [...cardSummary.pendingExactFixed, ...cashSummary.pendingExactFixed];
  container.querySelectorAll('[data-home-quick-fixed]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const cat = allPending.find((c) => c.id === btn.dataset.homeQuickFixed);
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
}
