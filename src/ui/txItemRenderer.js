import { escapeHtml, formatMoney, formatShortDate } from '../lib/formatters.js';

export function renderTransactionRow(tx, categories, exchangeRate) {
  let emoji = '💸';
  let title = '';
  let subtitle = '';
  let amountText = '';
  let amountClass = '';
  let equivText = '';

  if (tx.type === 'card_payment') {
    emoji = '💳';
    title = tx.note || 'Pago de tarjeta';
    subtitle = tx.deductFromCash
      ? `Desde efectivo/transf. (${tx.cashCurrency === 'USD' ? 'US$' : 'RD$'}) · ${formatShortDate(tx.date)}`
      : `Pago externo · ${formatShortDate(tx.date)}`;
    amountText = formatMoney(tx.cardAmount, tx.cardCurrency);
    amountClass = '';
    if (tx.cardCurrency === 'USD') {
      equivText = `≈ ${formatMoney(tx.cardAmount * exchangeRate, 'DOP')}`;
    }
  } else if (tx.type === 'currency_exchange') {
    emoji = '⇄';
    title = tx.note || 'Cambio de divisa';
    subtitle = `${formatMoney(tx.fromAmount, tx.fromCurrency)} → ${formatMoney(tx.toAmount, tx.toCurrency)} · ${formatShortDate(tx.date)}`;
    amountText = formatMoney(tx.toAmount, tx.toCurrency);
    amountClass = '';
  } else {
    const cat = categories.find((c) => c.id === tx.categoryId);
    const isOtrosCash = tx.categoryId === 'cat-otros-efectivo';
    emoji = cat ? cat.emoji : isOtrosCash ? '💵' : tx.type === 'income' ? '💰' : '🌸';
    const catName = cat ? cat.name : isOtrosCash ? 'Otros' : 'Movimiento';
    title = tx.note ? tx.note : catName;
    const accLabel = tx.account === 'credit_card' ? 'Tarjeta' : 'Efectivo / Transf.';
    const fixedTag = cat && cat.isFixed ? 'Fijo · ' : '';
    subtitle = `${tx.note && tx.note !== catName ? `${catName} · ` : ''}${fixedTag}${accLabel} · ${formatShortDate(tx.date)}`;

    const isIncome = tx.type === 'income';
    amountClass = isIncome ? 'text-income' : 'text-expense';
    amountText = `${isIncome ? '+' : '-'}${formatMoney(tx.amount, tx.currency)}`;
    if (tx.currency === 'USD') {
      equivText = `≈ ${formatMoney(tx.amount * exchangeRate, 'DOP')}`;
    }
  }

  return `
    <button type="button" class="tx-item" data-tx-id="${escapeHtml(tx.id)}">
      <div class="tx-left">
        <div class="tx-emoji">${escapeHtml(emoji)}</div>
        <div class="tx-meta">
          <div class="tx-title">${escapeHtml(title)}</div>
          <div class="tx-sub">${escapeHtml(subtitle)}</div>
        </div>
      </div>
      <div class="tx-right">
        <div class="tx-amount tabular-nums ${amountClass}">${escapeHtml(amountText)}</div>
        ${equivText ? `<div class="tx-equiv tabular-nums">${escapeHtml(equivText)}</div>` : ''}
      </div>
    </button>
  `;
}
