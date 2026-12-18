import { parseLocalDate, round2, toLocalDateKey } from './formatters.js';

/**
 * Pure credit card billing cycle calculator using local calendar dates.
 */

function clampDay(year, monthIndex0, desiredDay) {
  const lastDay = new Date(year, monthIndex0 + 1, 0).getDate();
  const safe = Math.max(1, Math.min(31, Number(desiredDay) || 1));
  return Math.min(safe, lastDay);
}

function makeDate(year, monthIndex0, day) {
  return new Date(year, monthIndex0, clampDay(year, monthIndex0, day));
}

function addDays(date, days) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

function diffDays(fromDate, toDate) {
  const a = new Date(fromDate.getFullYear(), fromDate.getMonth(), fromDate.getDate());
  const b = new Date(toDate.getFullYear(), toDate.getMonth(), toDate.getDate());
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}

export function computeBillingCycle(transactions, settings, referenceDate = new Date()) {
  const today = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );

  const cutoffDay = Number(settings.cutoffDay) || 15;
  const dueDay = Number(settings.dueDay) || 5;
  const rate = Number(settings.exchangeRate) > 0 ? Number(settings.exchangeRate) : 60;

  const y = today.getFullYear();
  const m = today.getMonth();

  const cutoffThisMonth = makeDate(y, m, cutoffDay);

  let cycleStartDate;
  let cycleEndDate;

  if (today.getTime() <= cutoffThisMonth.getTime()) {
    const prevCutoff = makeDate(y, m - 1, cutoffDay);
    cycleStartDate = addDays(prevCutoff, 1);
    cycleEndDate = cutoffThisMonth;
  } else {
    cycleStartDate = addDays(cutoffThisMonth, 1);
    cycleEndDate = makeDate(y, m + 1, cutoffDay);
  }

  // Next due date on or after today
  let nextDueDate = makeDate(y, m, dueDay);
  if (nextDueDate.getTime() < today.getTime()) {
    nextDueDate = makeDate(y, m + 1, dueDay);
  }

  const cycleStart = toLocalDateKey(cycleStartDate);
  const cycleEnd = toLocalDateKey(cycleEndDate);
  const nextDue = toLocalDateKey(nextDueDate);

  const daysUntilCutoff = Math.max(0, diffDays(today, cycleEndDate));
  const daysUntilDue = Math.max(0, diffDays(today, nextDueDate));

  let cycleSpendDOP = 0;
  let cycleSpendUSD = 0;

  for (const tx of transactions) {
    if (!tx || tx.account !== 'credit_card') continue;
    if (tx.type !== 'expense' && tx.type !== 'income') continue;
    if (typeof tx.date !== 'string') continue;

    if (tx.date >= cycleStart && tx.date <= cycleEnd) {
      const amt = Number(tx.amount) || 0;
      const sign = tx.type === 'expense' ? 1 : -1;
      if (tx.currency === 'USD') cycleSpendUSD += sign * amt;
      else cycleSpendDOP += sign * amt;
    }
  }

  cycleSpendDOP = round2(cycleSpendDOP);
  cycleSpendUSD = round2(cycleSpendUSD);
  const cycleSpendTotalDOP = round2(cycleSpendDOP + cycleSpendUSD * rate);

  return {
    cycleStart,
    cycleEnd,
    nextDue,
    daysUntilCutoff,
    daysUntilDue,
    cycleSpendDOP,
    cycleSpendUSD,
    cycleSpendTotalDOP,
    parseLocalDate,
  };
}
