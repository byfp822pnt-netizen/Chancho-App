import { formatMoney, round2 } from './formatters.js';

/**
 * Pure financial calculations for Finanzas María.
 *
 * Rules:
 * - Cash/Transfer has real independent DOP and USD sub-balances.
 * - Credit card has real independent DOP and USD debt sub-balances.
 * - Credit card has TWO independent fixed limits: cardLimitDOP and cardLimitUSD.
 * - exchangeRate is used for unified RD$ totals, monthly summaries, and 50/50 plan.
 * - card_payment and currency_exchange NEVER count as monthly income or expense.
 */

export function computeBalances(transactions, settings) {
  const rate = Number(settings.exchangeRate) > 0 ? Number(settings.exchangeRate) : 60;

  let cashDOP = Number(settings.initialCashDOP) || 0;
  let cashUSD = Number(settings.initialCashUSD) || 0;
  let cardDebtDOP = Number(settings.initialCardDebtDOP) || 0;
  let cardDebtUSD = Number(settings.initialCardDebtUSD) || 0;

  for (const tx of transactions) {
    if (!tx) continue;

    if (tx.type === 'income') {
      const amt = Number(tx.amount) || 0;
      if (tx.account === 'cash') {
        if (tx.currency === 'USD') cashUSD += amt;
        else cashDOP += amt;
      } else if (tx.account === 'credit_card') {
        // Refund / credit to card reduces debt
        if (tx.currency === 'USD') cardDebtUSD -= amt;
        else cardDebtDOP -= amt;
      }
    } else if (tx.type === 'expense') {
      const amt = Number(tx.amount) || 0;
      if (tx.account === 'cash') {
        if (tx.currency === 'USD') cashUSD -= amt;
        else cashDOP -= amt;
      } else if (tx.account === 'credit_card') {
        if (tx.currency === 'USD') cardDebtUSD += amt;
        else cardDebtDOP += amt;
      }
    } else if (tx.type === 'card_payment') {
      const cardAmt = Number(tx.cardAmount) || 0;
      if (tx.cardCurrency === 'USD') cardDebtUSD -= cardAmt;
      else cardDebtDOP -= cardAmt;

      if (tx.deductFromCash) {
        const cashAmt = Number(tx.cashAmount) || 0;
        if (tx.cashCurrency === 'USD') cashUSD -= cashAmt;
        else cashDOP -= cashAmt;
      }
    } else if (tx.type === 'currency_exchange') {
      const fromAmt = Number(tx.fromAmount) || 0;
      const toAmt = Number(tx.toAmount) || 0;
      if (tx.fromCurrency === 'USD') cashUSD -= fromAmt;
      else cashDOP -= fromAmt;

      if (tx.toCurrency === 'USD') cashUSD += toAmt;
      else cashDOP += toAmt;
    }
  }

  cashDOP = round2(cashDOP);
  cashUSD = round2(cashUSD);
  cardDebtDOP = round2(cardDebtDOP);
  cardDebtUSD = round2(cardDebtUSD);

  const cashTotalDOP = round2(cashDOP + cashUSD * rate);
  const cardDebtTotalDOP = round2(cardDebtDOP + cardDebtUSD * rate);

  const cardLimitDOP = round2(Number(settings.cardLimitDOP) || 0);
  const cardLimitUSD = round2(Number(settings.cardLimitUSD) || 0);

  const cardAvailableDOP = cardLimitDOP > 0 ? round2(cardLimitDOP - cardDebtDOP) : 0;
  const cardAvailableUSD = cardLimitUSD > 0 ? round2(cardLimitUSD - cardDebtUSD) : 0;

  const cardUsagePctDOP = cardLimitDOP > 0 ? Math.max(0, round2((cardDebtDOP / cardLimitDOP) * 100)) : 0;
  const cardUsagePctUSD = cardLimitUSD > 0 ? Math.max(0, round2((cardDebtUSD / cardLimitUSD) * 100)) : 0;

  return {
    exchangeRate: rate,
    cashDOP,
    cashUSD,
    cashTotalDOP,
    cardDebtDOP,
    cardDebtUSD,
    cardDebtTotalDOP,
    cardLimitDOP,
    cardLimitUSD,
    cardAvailableDOP,
    cardAvailableUSD,
    cardUsagePctDOP,
    cardUsagePctUSD,
    netWorthDOP: round2(cashTotalDOP - cardDebtTotalDOP),
  };
}

export function computeMonthlySummary(transactions, monthKey, exchangeRate) {
  const rate = Number(exchangeRate) > 0 ? Number(exchangeRate) : 60;

  let incomeDOP = 0;
  let incomeUSD = 0;
  let expenseDOP = 0;
  let expenseUSD = 0;
  let txCount = 0;

  for (const tx of transactions) {
    if (!tx || typeof tx.date !== 'string' || !tx.date.startsWith(monthKey)) continue;
    if (tx.type !== 'income' && tx.type !== 'expense') continue;

    txCount += 1;
    const amt = Number(tx.amount) || 0;
    if (tx.type === 'income') {
      if (tx.currency === 'USD') incomeUSD += amt;
      else incomeDOP += amt;
    } else {
      if (tx.currency === 'USD') expenseUSD += amt;
      else expenseDOP += amt;
    }
  }

  incomeDOP = round2(incomeDOP);
  incomeUSD = round2(incomeUSD);
  expenseDOP = round2(expenseDOP);
  expenseUSD = round2(expenseUSD);

  const totalIncomeDOP = round2(incomeDOP + incomeUSD * rate);
  const totalExpenseDOP = round2(expenseDOP + expenseUSD * rate);
  const netDOP = round2(totalIncomeDOP - totalExpenseDOP);

  return {
    monthKey,
    incomeDOP,
    incomeUSD,
    expenseDOP,
    expenseUSD,
    totalIncomeDOP,
    totalExpenseDOP,
    netDOP,
    txCount,
  };
}

export function computeCategoryBudgets(transactions, categories, monthKey, exchangeRate) {
  const rate = Number(exchangeRate) > 0 ? Number(exchangeRate) : 60;
  const spentByCategory = new Map();

  for (const tx of transactions) {
    if (!tx || tx.type !== 'expense') continue;
    if (typeof tx.date !== 'string' || !tx.date.startsWith(monthKey)) continue;

    const amt = Number(tx.amount) || 0;
    const dopValue = tx.currency === 'USD' ? amt * rate : amt;
    spentByCategory.set(tx.categoryId, (spentByCategory.get(tx.categoryId) || 0) + dopValue);
  }

  const expenseCategories = categories.filter((c) => c.type === 'expense');

  return expenseCategories.map((cat) => {
    const budget = round2(Number(cat.monthlyBudgetDOP) || 0);
    const spent = round2(spentByCategory.get(cat.id) || 0);
    const ratio = budget > 0 ? spent / budget : 0;
    const pct = budget > 0 ? round2(ratio * 100) : 0;

    let status = 'none';
    if (budget > 0) {
      if (ratio >= 1) status = 'exceeded';
      else if (ratio >= 0.8) status = 'warning';
      else status = 'ok';
    }

    return {
      category: cat,
      budgetDOP: budget,
      spentDOP: spent,
      remainingDOP: budget > 0 ? round2(budget - spent) : 0,
      pct,
      status,
    };
  });
}

/**
 * Computes María's 50/50 monthly plan:
 * - Salary & 50% savings target
 * - 7 fixed expenses (card vs transfer), covered vs pending vs overrun
 * - Remaining budget for non-essential / discretionary spending
 */
export function computeMonthlyPlan(transactions, categories, settings, monthKey) {
  const rate = Number(settings.exchangeRate) > 0 ? Number(settings.exchangeRate) : 60;
  const salaryDOP = round2(Number(settings.monthlySalaryDOP) || 0);
  const rawPct = settings.savingsGoalPct === undefined ? 50 : Number(settings.savingsGoalPct);
  const savingsGoalPct = Math.min(100, Math.max(0, Number.isFinite(rawPct) ? rawPct : 50));

  const savingsTargetDOP = round2(salaryDOP * (savingsGoalPct / 100));
  const spendingBudgetDOP = round2(salaryDOP - savingsTargetDOP);

  const catMap = new Map();
  for (const c of categories) catMap.set(c.id, c);

  const monthExpenses = transactions.filter(
    (tx) =>
      tx &&
      tx.type === 'expense' &&
      !tx.cycleClosed &&
      typeof tx.date === 'string' &&
      tx.date.startsWith(monthKey)
  );

  let extraIncomeDOP = 0;
  for (const tx of transactions) {
    if (!tx || tx.type !== 'income' || typeof tx.date !== 'string' || !tx.date.startsWith(monthKey)) continue;
    const amt = Number(tx.amount) || 0;
    extraIncomeDOP += tx.currency === 'USD' ? amt * rate : amt;
  }
  extraIncomeDOP = round2(extraIncomeDOP);
  const totalIncomeMonthDOP = round2(salaryDOP + extraIncomeDOP);

  // Track spending by category (DOP + native) and by account
  const spentDOPByCat = new Map();
  const spentNativeByCat = new Map(); // { amount, mixed }
  let monthCardSpentDOP = 0;
  let monthCardSpentUSD = 0;
  let monthCardDiscretionaryDOP = 0;
  let monthCashDiscretionaryDOP = 0;
  let monthTransferSpentTotalDOP = 0;

  for (const tx of monthExpenses) {
    const amt = Number(tx.amount) || 0;
    const curr = tx.currency === 'USD' ? 'USD' : 'DOP';
    const dopVal = curr === 'USD' ? amt * rate : amt;
    const cat = catMap.get(tx.categoryId);

    spentDOPByCat.set(tx.categoryId, (spentDOPByCat.get(tx.categoryId) || 0) + dopVal);

    const prevNative = spentNativeByCat.get(tx.categoryId);
    if (!prevNative) {
      spentNativeByCat.set(tx.categoryId, { amount: amt, currency: curr, mixed: false });
    } else if (!prevNative.mixed && prevNative.currency === curr) {
      prevNative.amount += amt;
    } else {
      prevNative.mixed = true;
    }

    if (tx.account === 'credit_card') {
      if (curr === 'USD') monthCardSpentUSD += amt;
      else monthCardSpentDOP += amt;
      if (!cat || !cat.isFixed) {
        monthCardDiscretionaryDOP += dopVal;
      }
    } else {
      monthTransferSpentTotalDOP += dopVal;
      if (!cat || !cat.isFixed) {
        monthCashDiscretionaryDOP += dopVal;
      }
    }
  }

  monthCardSpentDOP = round2(monthCardSpentDOP);
  monthCardSpentUSD = round2(monthCardSpentUSD);
  const monthCardSpentTotalDOP = round2(monthCardSpentDOP + monthCardSpentUSD * rate);
  monthCardDiscretionaryDOP = round2(monthCardDiscretionaryDOP);
  monthCashDiscretionaryDOP = round2(monthCashDiscretionaryDOP);
  monthTransferSpentTotalDOP = round2(monthTransferSpentTotalDOP);

  const fixedCategories = categories.filter((c) => c.type === 'expense' && c.isFixed);
  let fixedBudgetTotalDOP = 0;
  let fixedCoveredTotalDOP = 0;
  let fixedPendingTotalDOP = 0;
  let fixedOverrunTotalDOP = 0;
  let fixedCoveredCount = 0;

  let fixedCardBudgetDOP = 0;
  let fixedCardCoveredDOP = 0;
  let fixedCardPendingDOP = 0;
  let fixedCardOverrunDOP = 0;
  let fixedCardPendingCount = 0;
  let fixedCardTotalCount = 0;
  let fixedCardCoveredCount = 0;

  let fixedTransferBudgetDOP = 0;
  let fixedTransferCoveredDOP = 0;
  let fixedTransferPendingDOP = 0;
  let fixedTransferOverrunDOP = 0;
  let fixedTransferPendingCount = 0;
  let fixedTransferTotalCount = 0;
  let fixedTransferCoveredCount = 0;

  const fixedItems = fixedCategories.map((cat) => {
    const expectedCurrency = cat.expectedCurrency === 'USD' ? 'USD' : 'DOP';
    const expectedAmount = round2(Number(cat.expectedAmount) || 0);
    const expectedDOP = expectedCurrency === 'USD' ? round2(expectedAmount * rate) : expectedAmount;
    const spentDOP = round2(spentDOPByCat.get(cat.id) || 0);

    const nativeInfo = spentNativeByCat.get(cat.id);
    let spentNative = 0;
    if (nativeInfo) {
      if (!nativeInfo.mixed && nativeInfo.currency === expectedCurrency) {
        spentNative = round2(nativeInfo.amount);
      } else {
        spentNative = expectedCurrency === 'USD' ? round2(spentDOP / rate) : spentDOP;
      }
    }

    const coveredDOP = round2(Math.min(spentDOP, expectedDOP));
    const pendingDOP = round2(Math.max(0, expectedDOP - spentDOP));
    const pendingNative = expectedCurrency === 'USD'
      ? round2(Math.max(0, expectedAmount - spentNative))
      : pendingDOP;
    const overrunDOP = round2(Math.max(0, spentDOP - expectedDOP));
    const pct = expectedDOP > 0 ? round2((spentDOP / expectedDOP) * 100) : 0;

    let status = 'pending';
    if (expectedDOP > 0 && pendingDOP <= 0.01) status = 'covered';
    else if (spentDOP > 0) status = 'partial';

    fixedBudgetTotalDOP += expectedDOP;
    fixedCoveredTotalDOP += coveredDOP;
    fixedPendingTotalDOP += pendingDOP;
    fixedOverrunTotalDOP += overrunDOP;
    if (status === 'covered') fixedCoveredCount += 1;

    const isCard = cat.defaultAccount === 'credit_card';
    if (isCard) {
      fixedCardTotalCount += 1;
      fixedCardBudgetDOP += expectedDOP;
      fixedCardCoveredDOP += coveredDOP;
      fixedCardPendingDOP += pendingDOP;
      fixedCardOverrunDOP += overrunDOP;
      if (status === 'covered') fixedCardCoveredCount += 1;
      else fixedCardPendingCount += 1;
    } else {
      fixedTransferTotalCount += 1;
      fixedTransferBudgetDOP += expectedDOP;
      fixedTransferCoveredDOP += coveredDOP;
      fixedTransferPendingDOP += pendingDOP;
      fixedTransferOverrunDOP += overrunDOP;
      if (status === 'covered') fixedTransferCoveredCount += 1;
      else fixedTransferPendingCount += 1;
    }

    return {
      category: cat,
      expectedAmount,
      expectedCurrency,
      expectedDOP,
      spentDOP,
      spentNative,
      coveredDOP,
      pendingDOP,
      pendingNative,
      overrunDOP,
      pct,
      status,
    };
  });

  fixedBudgetTotalDOP = round2(fixedBudgetTotalDOP);
  fixedCoveredTotalDOP = round2(fixedCoveredTotalDOP);
  fixedPendingTotalDOP = round2(fixedPendingTotalDOP);
  fixedOverrunTotalDOP = round2(fixedOverrunTotalDOP);

  fixedCardBudgetDOP = round2(fixedCardBudgetDOP);
  fixedCardCoveredDOP = round2(fixedCardCoveredDOP);
  fixedCardPendingDOP = round2(fixedCardPendingDOP);
  fixedCardOverrunDOP = round2(fixedCardOverrunDOP);

  fixedTransferBudgetDOP = round2(fixedTransferBudgetDOP);
  fixedTransferCoveredDOP = round2(fixedTransferCoveredDOP);
  fixedTransferPendingDOP = round2(fixedTransferPendingDOP);
  fixedTransferOverrunDOP = round2(fixedTransferOverrunDOP);

  const cardFreeImpactDOP = round2(monthCardDiscretionaryDOP + fixedCardOverrunDOP);
  const cashFreeImpactDOP = round2(monthCashDiscretionaryDOP + fixedTransferOverrunDOP);

  // Discretionary (non-essential) expenses
  const discretionaryByCatMap = new Map();
  let discretionarySpentDOP = 0;

  for (const tx of monthExpenses) {
    const cat = catMap.get(tx.categoryId);
    if (cat && cat.isFixed) continue;
    const amt = Number(tx.amount) || 0;
    const dopVal = tx.currency === 'USD' ? amt * rate : amt;
    discretionarySpentDOP += dopVal;
    const key = cat ? cat.id : 'cat-libres';
    discretionaryByCatMap.set(key, (discretionaryByCatMap.get(key) || 0) + dopVal);
  }

  discretionarySpentDOP = round2(discretionarySpentDOP);

  const discretionaryByCategory = Array.from(discretionaryByCatMap.entries())
    .map(([catId, spent]) => ({
      category: catMap.get(catId) || (
        catId === 'cat-otros-efectivo'
          ? { id: 'cat-otros-efectivo', name: 'Otros', emoji: '💵', color: '#8B6CE8' }
          : { id: catId, name: 'Libres', emoji: '✨', color: '#D988A1' }
      ),
      spentDOP: round2(spent),
    }))
    .sort((a, b) => b.spentDOP - a.spentDOP);

  const discretionaryBudgetDOP = round2(spendingBudgetDOP - fixedBudgetTotalDOP);
  const discretionaryUsedTotalDOP = round2(discretionarySpentDOP + fixedOverrunTotalDOP);
  const discretionaryRemainingDOP = round2(discretionaryBudgetDOP - discretionaryUsedTotalDOP);
  const discretionaryUsedPct = discretionaryBudgetDOP > 0
    ? Math.max(0, round2((discretionaryUsedTotalDOP / discretionaryBudgetDOP) * 100))
    : 0;

  let discretionaryStatus = 'ok';
  if (discretionaryRemainingDOP < 0) discretionaryStatus = 'exceeded';
  else if (discretionaryUsedPct >= 80) discretionaryStatus = 'warning';

  const totalSpentMonthDOP = round2(fixedCoveredTotalDOP + fixedOverrunTotalDOP + discretionarySpentDOP);
  const projectedSavingsDOP = round2(totalIncomeMonthDOP - totalSpentMonthDOP - fixedPendingTotalDOP);
  const closedCardCycleDOP = round2(Number(settings.closedCardCycleDOP) || 0);
  const currentSavingsDOP = round2(totalIncomeMonthDOP - closedCardCycleDOP - monthTransferSpentTotalDOP);

  return {
    monthKey,
    exchangeRate: rate,
    salaryDOP,
    extraIncomeDOP,
    totalIncomeMonthDOP,
    savingsGoalPct,
    savingsTargetDOP,
    spendingBudgetDOP,
    closedCardCycleDOP,
    currentSavingsDOP,

    fixedItems,
    fixedTotalCount: fixedItems.length,
    fixedCoveredCount,
    fixedBudgetTotalDOP,
    fixedCoveredTotalDOP,
    fixedPendingTotalDOP,
    fixedOverrunTotalDOP,

    fixedCardBudgetDOP,
    fixedCardCoveredDOP,
    fixedCardPendingDOP,
    fixedCardOverrunDOP,
    fixedCardPendingCount,
    fixedCardTotalCount,
    fixedCardCoveredCount,

    fixedTransferBudgetDOP,
    fixedTransferCoveredDOP,
    fixedTransferPendingDOP,
    fixedTransferOverrunDOP,
    fixedTransferPendingCount,
    fixedTransferTotalCount,
    fixedTransferCoveredCount,

    monthCardSpentDOP,
    monthCardSpentUSD,
    monthCardSpentTotalDOP,
    monthCardDiscretionaryDOP,
    monthCashDiscretionaryDOP,
    monthTransferSpentTotalDOP,
    cardFreeImpactDOP,
    cashFreeImpactDOP,

    discretionaryBudgetDOP,
    discretionarySpentDOP,
    discretionaryUsedTotalDOP,
    discretionaryRemainingDOP,
    discretionaryUsedPct,
    discretionaryStatus,
    discretionaryByCategory,

    totalSpentMonthDOP,
    projectedSavingsDOP,
    savingsProtected: discretionaryRemainingDOP >= 0,
  };
}

export function computeCardCycleSummary(transactions, categories, settings) {
  const rate = Number(settings.exchangeRate) > 0 ? Number(settings.exchangeRate) : 60;
  const limitDOP = Number(settings.cardSpendingLimitDOP) > 0
    ? round2(settings.cardSpendingLimitDOP)
    : 30500;

  const catMap = new Map();
  for (const c of categories) catMap.set(c.id, c);

  let fixedDOP = 0;
  let libresDOP = 0;
  let imprevistosDOP = 0;
  const coveredCardCatIds = new Set();

  for (const tx of transactions) {
    if (!tx || tx.type !== 'expense' || tx.account !== 'credit_card' || tx.cycleClosed) continue;
    const amt = Number(tx.amount) || 0;
    const dopVal = tx.currency === 'USD' ? amt * rate : amt;
    const cat = catMap.get(tx.categoryId);
    if (tx.categoryId) coveredCardCatIds.add(tx.categoryId);

    if (cat && cat.isFixed) {
      fixedDOP += dopVal;
    } else if (tx.categoryId === 'cat-imprevistos') {
      imprevistosDOP += dopVal;
    } else {
      libresDOP += dopVal;
    }
  }

  const pendingExactFixed = categories.filter(
    (c) =>
      c &&
      c.type === 'expense' &&
      c.isFixed &&
      !c.isCumulative &&
      c.defaultAccount === 'credit_card' &&
      !coveredCardCatIds.has(c.id)
  );

  fixedDOP = round2(fixedDOP);
  libresDOP = round2(libresDOP);
  imprevistosDOP = round2(imprevistosDOP);

  const totalDOP = round2(fixedDOP + libresDOP + imprevistosDOP);
  const remainingDOP = round2(limitDOP - totalDOP);
  const pct = limitDOP > 0 ? Math.max(0, round2((totalDOP / limitDOP) * 100)) : 0;

  const fixedPct = totalDOP > 0 ? round2((fixedDOP / totalDOP) * 100) : 0;
  const libresPct = totalDOP > 0 ? round2((libresDOP / totalDOP) * 100) : 0;
  const imprevistosPct = totalDOP > 0 ? round2((imprevistosDOP / totalDOP) * 100) : 0;

  let alertLevel = 'ok';
  let alertMessage = '';
  if (pct >= 100) {
    alertLevel = 'exceeded';
    alertMessage = `Superaste tu límite de ${formatMoney(limitDOP, 'DOP')} por ${formatMoney(Math.abs(remainingDOP), 'DOP')}`;
  } else if (pct >= 90) {
    alertLevel = 'danger';
    alertMessage = `Muy cerca de tu límite de ${formatMoney(limitDOP, 'DOP')} · Solo quedan ${formatMoney(remainingDOP, 'DOP')}`;
  } else if (pct >= 70) {
    alertLevel = 'warning';
    alertMessage = `Te estás acercando a tu límite de ${formatMoney(limitDOP, 'DOP')} · Quedan ${formatMoney(remainingDOP, 'DOP')}`;
  }

  return {
    limitDOP,
    totalDOP,
    remainingDOP,
    pct,
    fixedDOP,
    libresDOP,
    imprevistosDOP,
    fixedPct,
    libresPct,
    imprevistosPct,
    alertLevel,
    alertMessage,
    pendingExactFixed,
    allExactFixedCovered: pendingExactFixed.length === 0,
  };
}

export function computeCashMonthSummary(transactions, settings, monthKey, categories = []) {
  const rate = Number(settings.exchangeRate) > 0 ? Number(settings.exchangeRate) : 60;
  const limitDOP = Number(settings.cashSpendingLimitDOP) > 0
    ? round2(settings.cashSpendingLimitDOP)
    : 6500;

  let totalDOP = 0;
  let familiaCovered = false;
  for (const tx of transactions) {
    if (!tx || tx.type !== 'expense' || tx.account !== 'cash') continue;
    if (typeof tx.date !== 'string' || !tx.date.startsWith(monthKey)) continue;
    const amt = Number(tx.amount) || 0;
    totalDOP += tx.currency === 'USD' ? amt * rate : amt;
    if (tx.categoryId === 'cat-familia') familiaCovered = true;
  }

  const familiaCat = categories.find((c) => c.id === 'cat-familia') || {
    id: 'cat-familia',
    name: 'Aporte Familiar',
    emoji: '🏡',
    expectedAmount: 5000,
    expectedCurrency: 'DOP',
    defaultAccount: 'cash',
  };
  const pendingExactFixed = familiaCovered ? [] : [familiaCat];

  totalDOP = round2(totalDOP);
  const remainingDOP = round2(limitDOP - totalDOP);
  const pct = limitDOP > 0 ? Math.max(0, round2((totalDOP / limitDOP) * 100)) : 0;

  let alertLevel = 'ok';
  let alertMessage = '';
  if (pct >= 100) {
    alertLevel = 'exceeded';
    alertMessage = `Superaste tu límite de ${formatMoney(limitDOP, 'DOP')} por ${formatMoney(Math.abs(remainingDOP), 'DOP')}`;
  } else if (pct >= 90) {
    alertLevel = 'danger';
    alertMessage = `Muy cerca de tu límite de ${formatMoney(limitDOP, 'DOP')} · Solo quedan ${formatMoney(remainingDOP, 'DOP')}`;
  } else if (pct >= 70) {
    alertLevel = 'warning';
    alertMessage = `Te estás acercando a tu límite de ${formatMoney(limitDOP, 'DOP')} · Quedan ${formatMoney(remainingDOP, 'DOP')}`;
  }

  return {
    limitDOP,
    totalDOP,
    remainingDOP,
    pct,
    alertLevel,
    alertMessage,
    pendingExactFixed,
    allExactFixedCovered: pendingExactFixed.length === 0,
  };
}

export function toDOP(amount, currency, exchangeRate) {
  const amt = Number(amount) || 0;
  const rate = Number(exchangeRate) > 0 ? Number(exchangeRate) : 60;
  return currency === 'USD' ? round2(amt * rate) : round2(amt);
}

/**
 * Partitions transactions into two non-overlapping buckets:
 * - creditCard: charges/refunds on credit_card + external card_payment (!deductFromCash)
 * - cash: cash/transfer expenses/incomes, currency_exchange, and card_payment with deductFromCash
 */
export function partitionTransactionsByAccount(transactions, exchangeRate) {
  const rate = Number(exchangeRate) > 0 ? Number(exchangeRate) : 60;

  const creditItems = [];
  let cardSpentDOP = 0;
  let cardSpentUSD = 0;

  const cashItems = [];
  let cashSpentDOP = 0;
  let cashSpentUSD = 0;
  let cashIncomeTotalDOP = 0;
  let cardPaymentsOutDOP = 0;

  for (const tx of transactions) {
    if (!tx) continue;

    if (tx.type === 'card_payment') {
      if (tx.deductFromCash) {
        cashItems.push(tx);
        const pAmt = Number(tx.cashAmount) || 0;
        const pCurr = tx.cashCurrency === 'USD' ? 'USD' : 'DOP';
        cardPaymentsOutDOP += pCurr === 'USD' ? pAmt * rate : pAmt;
      } else {
        creditItems.push(tx);
      }
      continue;
    }

    if (tx.type === 'currency_exchange') {
      cashItems.push(tx);
      continue;
    }

    if (tx.account === 'extra_income') {
      continue;
    }

    if (tx.account === 'credit_card') {
      creditItems.push(tx);
      if (tx.type === 'expense') {
        const amt = Number(tx.amount) || 0;
        if (tx.currency === 'USD') cardSpentUSD += amt;
        else cardSpentDOP += amt;
      }
    } else {
      cashItems.push(tx);
      const amt = Number(tx.amount) || 0;
      if (tx.type === 'expense') {
        if (tx.currency === 'USD') cashSpentUSD += amt;
        else cashSpentDOP += amt;
      } else if (tx.type === 'income') {
        cashIncomeTotalDOP += tx.currency === 'USD' ? amt * rate : amt;
      }
    }
  }

  cardSpentDOP = round2(cardSpentDOP);
  cardSpentUSD = round2(cardSpentUSD);
  const cardSpentTotalDOP = round2(cardSpentDOP + cardSpentUSD * rate);

  cashSpentDOP = round2(cashSpentDOP);
  cashSpentUSD = round2(cashSpentUSD);
  const cashSpentTotalDOP = round2(cashSpentDOP + cashSpentUSD * rate);

  return {
    creditCard: {
      items: creditItems,
      spentDOP: cardSpentDOP,
      spentUSD: cardSpentUSD,
      spentTotalDOP: cardSpentTotalDOP,
      count: creditItems.length,
    },
    cash: {
      items: cashItems,
      spentDOP: cashSpentDOP,
      spentUSD: cashSpentUSD,
      spentTotalDOP: cashSpentTotalDOP,
      incomeTotalDOP: round2(cashIncomeTotalDOP),
      cardPaymentsOutDOP: round2(cardPaymentsOutDOP),
      count: cashItems.length,
    },
  };
}
