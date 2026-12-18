import { IndexedDbRepository } from '../src/db/indexedDbRepository.js';
import { DEFAULT_CATEGORIES, DEFAULT_SETTINGS } from '../src/db/defaults.js';
import { FinanceStore } from '../src/state/store.js';
import { buildBackupPayload, validateBackupPayload } from '../src/lib/backup.js';
import { computeBillingCycle } from '../src/lib/billingCycle.js';
import {
  computeBalances,
  computeCardCycleSummary,
  computeCashMonthSummary,
  computeCategoryBudgets,
  computeMonthlyPlan,
  computeMonthlySummary,
  partitionTransactionsByAccount,
} from '../src/lib/calculations.js';

const results = [];

function assert(cond, msg) {
  if (!cond) throw new Error(msg || 'Assertion failed');
}

function assertEqual(actual, expected, msg) {
  if (actual !== expected) {
    throw new Error(`${msg || 'Expected equality'}: got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`);
  }
}

async function test(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
  } catch (err) {
    results.push({ name, ok: false, error: err?.message || String(err) });
  }
}

// 1. Zero state & no division by zero when card limits are 0
await test('Estado inicial en cero sin división por cero en límites', () => {
  const b = computeBalances([], DEFAULT_SETTINGS);
  assertEqual(b.cashDOP, 0);
  assertEqual(b.cashUSD, 0);
  assertEqual(b.cardDebtDOP, 0);
  assertEqual(b.cardDebtUSD, 0);
  assertEqual(b.cardUsagePctDOP, 0);
  assertEqual(b.cardUsagePctUSD, 0);
  assertEqual(b.cardAvailableDOP, 0);
  assertEqual(b.cardAvailableUSD, 0);
});

// 2. Dual currency balances + 2 independent credit card limits
await test('Sub-balances reales RD$/US$ y dos límites de tarjeta independientes', () => {
  const settings = {
    ...DEFAULT_SETTINGS,
    exchangeRate: 60,
    initialCashDOP: 10000,
    initialCashUSD: 100,
    cardLimitDOP: 50000,
    cardLimitUSD: 1000,
  };
  const txs = [
    { id: '1', type: 'income', account: 'cash', currency: 'DOP', amount: 5000, date: '2026-12-01' },
    { id: '2', type: 'expense', account: 'credit_card', currency: 'DOP', amount: 12500, date: '2026-12-02' },
    { id: '3', type: 'expense', account: 'credit_card', currency: 'USD', amount: 250, date: '2026-12-03' },
  ];
  const b = computeBalances(txs, settings);
  assertEqual(b.cashDOP, 15000);
  assertEqual(b.cashUSD, 100);
  assertEqual(b.cashTotalDOP, 21000); // 15000 + 100*60
  assertEqual(b.cardDebtDOP, 12500);
  assertEqual(b.cardDebtUSD, 250);
  assertEqual(b.cardDebtTotalDOP, 27500); // 12500 + 250*60
  assertEqual(b.cardAvailableDOP, 37500);
  assertEqual(b.cardAvailableUSD, 750);
  assertEqual(b.cardUsagePctDOP, 25);
  assertEqual(b.cardUsagePctUSD, 25);
});

// 3. Cross-currency card payment & external payment do NOT double count monthly expenses
await test('Pago de tarjeta (cruzado y externo) reduce deuda y NO duplica gasto mensual', () => {
  const settings = { ...DEFAULT_SETTINGS, exchangeRate: 60, initialCashDOP: 20000 };
  const txs = [
    { id: '1', type: 'expense', account: 'credit_card', currency: 'USD', amount: 100, date: '2026-12-05', categoryId: 'cat-shopping' },
    {
      id: '2',
      type: 'card_payment',
      cardCurrency: 'USD',
      cardAmount: 100,
      deductFromCash: true,
      cashCurrency: 'DOP',
      cashAmount: 6000,
      date: '2026-12-10',
    },
    { id: '3', type: 'expense', account: 'credit_card', currency: 'DOP', amount: 3000, date: '2026-12-11', categoryId: 'cat-food' },
    {
      id: '4',
      type: 'card_payment',
      cardCurrency: 'DOP',
      cardAmount: 1000,
      deductFromCash: false, // external payment
      date: '2026-12-12',
    },
  ];
  const b = computeBalances(txs, settings);
  assertEqual(b.cardDebtUSD, 0);
  assertEqual(b.cardDebtDOP, 2000);
  assertEqual(b.cashDOP, 14000); // 20000 - 6000 (external payment didn't touch cash)

  const summary = computeMonthlySummary(txs, '2026-12', 60);
  assertEqual(summary.txCount, 2); // Only the 2 expenses, NOT the 2 card payments
  assertEqual(summary.totalExpenseDOP, 9000); // 100*60 + 3000
  assertEqual(summary.totalIncomeDOP, 0);
});

// 4. Currency exchange between cash DOP and USD does not count as income/expense
await test('Cambio de divisa en efectivo mueve RD$ <-> US$ sin afectar ingresos/gastos', () => {
  const settings = { ...DEFAULT_SETTINGS, exchangeRate: 60, initialCashDOP: 12000, initialCashUSD: 0 };
  const txs = [
    {
      id: '1',
      type: 'currency_exchange',
      fromCurrency: 'DOP',
      fromAmount: 6000,
      toCurrency: 'USD',
      toAmount: 100,
      exchangeRateUsed: 60,
      date: '2026-12-12',
    },
  ];
  const b = computeBalances(txs, settings);
  assertEqual(b.cashDOP, 6000);
  assertEqual(b.cashUSD, 100);
  const summary = computeMonthlySummary(txs, '2026-12', 60);
  assertEqual(summary.txCount, 0);
  assertEqual(summary.totalIncomeDOP, 0);
  assertEqual(summary.totalExpenseDOP, 0);
});

// 5. Category budgets with warning (>=80%) and exceeded (>=100%) across DOP + USD
await test('Presupuestos mensuales: ok, warning (>=80%) y exceeded (>=100%) mezclando RD$ y US$', () => {
  const cats = [
    { id: 'c1', name: 'Comida', emoji: '🍽️', type: 'expense', monthlyBudgetDOP: 5000 },
    { id: 'c2', name: 'Compras', emoji: '🛍️', type: 'expense', monthlyBudgetDOP: 6000 },
  ];
  const txs = [
    { id: '1', type: 'expense', account: 'cash', currency: 'DOP', amount: 4200, categoryId: 'c1', date: '2026-12-03' }, // 84%
    { id: '2', type: 'expense', account: 'credit_card', currency: 'USD', amount: 110, categoryId: 'c2', date: '2026-12-04' }, // 6600 RD$ = 110%
  ];
  const budgets = computeCategoryBudgets(txs, cats, '2026-12', 60);
  const b1 = budgets.find((b) => b.category.id === 'c1');
  const b2 = budgets.find((b) => b.category.id === 'c2');
  assertEqual(b1.status, 'warning');
  assertEqual(b2.status, 'exceeded');
});

// 6. Billing cycle local date calculation (year boundary + Feb 31 clamping)
await test('Ciclo de facturación local: día de corte, cambio de año y febrero día 31', () => {
  const settings = { ...DEFAULT_SETTINGS, cutoffDay: 15, dueDay: 5, exchangeRate: 60 };
  const txs = [
    { id: '1', type: 'expense', account: 'credit_card', currency: 'DOP', amount: 1500, date: '2026-12-10' },
    { id: '2', type: 'expense', account: 'credit_card', currency: 'USD', amount: 20, date: '2026-12-15' },
    { id: '3', type: 'expense', account: 'credit_card', currency: 'DOP', amount: 999, date: '2026-11-10' }, // outside cycle
  ];
  // Reference date: Dec 15, 2026 (on cutoff day -> cycle is Nov 16..Dec 15)
  const cycle = computeBillingCycle(txs, settings, new Date(2026, 11, 15));
  assertEqual(cycle.cycleStart, '2026-11-16');
  assertEqual(cycle.cycleEnd, '2026-12-15');
  assertEqual(cycle.daysUntilCutoff, 0);
  assertEqual(cycle.nextDue, '2027-01-05');
  assertEqual(cycle.cycleSpendDOP, 1500);
  assertEqual(cycle.cycleSpendUSD, 20);

  // Feb clamping test with cutoffDay = 31
  const febCycle = computeBillingCycle([], { ...settings, cutoffDay: 31 }, new Date(2026, 1, 10));
  assertEqual(febCycle.cycleEnd, '2026-02-28');
});

// 7. Backup JSON build & strict validation
await test('Exportación y validación estricta de respaldo JSON v1', () => {
  const payload = buildBackupPayload({
    settings: DEFAULT_SETTINGS,
    categories: DEFAULT_CATEGORIES,
    templates: [],
    transactions: [{ id: 't1', type: 'expense', date: '2026-12-15', amount: 100 }],
  });
  const ok = validateBackupPayload(payload);
  assert(ok.valid, 'Backup válido debería pasar');

  const bad = validateBackupPayload({ version: 99, data: {} });
  assert(!bad.valid, 'Versión incompatible debe fallar');
});

// 8. Real IndexedDB repository integration test
await test('Persistencia real en IndexedDB (seed, add, load, import, reset)', async () => {
  const testDbName = `finanzas-maria-test-${Date.now()}`;
  const repo = new IndexedDbRepository(testDbName);
  await repo.init();

  const initial = await repo.loadAll();
  assert(initial.categories.length >= 10, 'Debe sembrar categorías por defecto');
  assertEqual(initial.transactions.length, 0, 'Debe iniciar sin movimientos');

  await repo.addTransaction({
    id: 'tx-test-1',
    type: 'expense',
    account: 'cash',
    currency: 'DOP',
    amount: 450,
    categoryId: 'cat-food',
    date: '2026-12-15',
    createdAt: Date.now(),
    note: 'Almuerzo prueba',
  });

  const afterAdd = await repo.loadAll();
  assertEqual(afterAdd.transactions.length, 1);
  assertEqual(afterAdd.transactions[0].amount, 450);

  await repo.resetAll();
  const afterReset = await repo.loadAll();
  assertEqual(afterReset.transactions.length, 0);

  // Cleanup test DB
  if (repo.db) repo.db.close();
  indexedDB.deleteDatabase(testDbName);
});

// 9. María's 50/50 Monthly Plan: 74,553 DOP salary, 7 fixed expenses (TC + Transfer), discretionary remainder
await test('Plan mensual 50/50: salario 74,553 DOP, 7 fijos y disponible no esencial', () => {
  const settings = { ...DEFAULT_SETTINGS, exchangeRate: 60 };
  const basePlan = computeMonthlyPlan([], DEFAULT_CATEGORIES, settings, '2026-12');

  assertEqual(basePlan.salaryDOP, 74553);
  assertEqual(basePlan.savingsTargetDOP, 37276.5);
  assertEqual(basePlan.spendingBudgetDOP, 37276.5);
  assertEqual(basePlan.fixedTotalCount, 7);
  // 3200 + 1300 + 3000 + (10*60=600) + 8000 + 5000 + 6000 = 27,100
  assertEqual(basePlan.fixedBudgetTotalDOP, 27100);
  assertEqual(basePlan.fixedCardPendingDOP, 22100); // 16,100 + 6,000 Gastos en Pareja
  assertEqual(basePlan.fixedTransferPendingDOP, 5000); // Aporte Familiar
  assertEqual(basePlan.discretionaryBudgetDOP, 10176.5);
  assertEqual(basePlan.discretionaryRemainingDOP, 10176.5);

  // Cover Netflix (10 USD) + Aporte Familiar (5,000 DOP)
  const txs = [
    { id: 'f1', type: 'expense', account: 'credit_card', currency: 'USD', amount: 10, categoryId: 'cat-netflix', date: '2026-12-05' },
    { id: 'f2', type: 'expense', account: 'cash', currency: 'DOP', amount: 5000, categoryId: 'cat-familia', date: '2026-12-06' },
  ];
  const coveredPlan = computeMonthlyPlan(txs, DEFAULT_CATEGORIES, settings, '2026-12');
  assertEqual(coveredPlan.fixedCoveredCount, 2);
  assertEqual(coveredPlan.fixedCoveredTotalDOP, 5600);
  assertEqual(coveredPlan.fixedPendingTotalDOP, 21500);
  assertEqual(coveredPlan.discretionaryRemainingDOP, 10176.5);

  // Verify 3 cumulative and 3 exact-amount fixed card categories (Salón, Transporte, Pareja are cumulative)
  const cardFixed = DEFAULT_CATEGORIES.filter((c) => c.type === 'expense' && c.isFixed && c.defaultAccount === 'credit_card');
  assertEqual(cardFixed.filter((c) => c.isCumulative).length, 3);
  assertEqual(cardFixed.filter((c) => !c.isCumulative).length, 3);
  assertEqual(DEFAULT_CATEGORIES.find((c) => c.id === 'cat-salon').isCumulative, true);

  // Verify exactly 2 non-essential expense categories: Libre and Imprevisto (⚡)
  const nonEssentialCats = DEFAULT_CATEGORIES.filter((c) => c.type === 'expense' && !c.isFixed);
  assertEqual(nonEssentialCats.length, 2);
  assertEqual(nonEssentialCats[0].name, 'Libre');
  assertEqual(nonEssentialCats[1].name, 'Imprevisto');
  assertEqual(nonEssentialCats[1].emoji, '⚡');

  // Add non-essential expense: Libre 1,500 DOP on Credit Card
  txs.push({ id: 'd1', type: 'expense', account: 'credit_card', currency: 'DOP', amount: 1500, categoryId: 'cat-libres', date: '2026-12-07' });
  const withDisc = computeMonthlyPlan(txs, DEFAULT_CATEGORIES, settings, '2026-12');
  assertEqual(withDisc.discretionaryRemainingDOP, 8676.5);
  assertEqual(withDisc.monthCardSpentTotalDOP, 2100); // 600 + 1500

  // Cumulative Transporte: 1200 + 800 = 2000 (partial, 6000 pending)
  txs.push({ id: 't1', type: 'expense', account: 'credit_card', currency: 'DOP', amount: 1200, categoryId: 'cat-transporte', date: '2026-12-07' });
  txs.push({ id: 't2', type: 'expense', account: 'credit_card', currency: 'DOP', amount: 800, categoryId: 'cat-transporte', date: '2026-12-08' });
  const withCum = computeMonthlyPlan(txs, DEFAULT_CATEGORIES, settings, '2026-12');
  const transpItem = withCum.fixedItems.find((f) => f.category.id === 'cat-transporte');
  assertEqual(transpItem.spentDOP, 2000);
  assertEqual(transpItem.pendingDOP, 6000);
  assertEqual(transpItem.status, 'partial');

  // Overrun on fixed category (extra 6,500 on Transporte -> total 8,500 vs 8,000) reduces discretionary by 500
  txs.push({ id: 'f3', type: 'expense', account: 'credit_card', currency: 'DOP', amount: 6500, categoryId: 'cat-transporte', date: '2026-12-09' });
  const withOverrun = computeMonthlyPlan(txs, DEFAULT_CATEGORIES, settings, '2026-12');
  assertEqual(withOverrun.fixedOverrunTotalDOP, 500);
  assertEqual(withOverrun.discretionaryRemainingDOP, 8176.5);

  // Exchange rate change to 61 updates Netflix DOP equivalent
  const rate61 = computeMonthlyPlan([], DEFAULT_CATEGORIES, { ...settings, exchangeRate: 61 }, '2026-12');
  assertEqual(rate61.fixedBudgetTotalDOP, 27110);
  assertEqual(rate61.discretionaryBudgetDOP, 10166.5);
});

// 10. Partition transactions into Credit Card vs Cash/Transfer
await test('Partición Tarjeta de Crédito vs Efectivo/Transferencia sin duplicar', () => {
  const txs = [
    { id: 'c1', type: 'expense', account: 'credit_card', currency: 'DOP', amount: 1500, date: '2026-12-10' },
    { id: 'c2', type: 'expense', account: 'credit_card', currency: 'USD', amount: 10, date: '2026-12-10' },
    { id: 'e1', type: 'expense', account: 'cash', currency: 'DOP', amount: 500, date: '2026-12-11' },
    {
      id: 'p1',
      type: 'card_payment',
      cardCurrency: 'DOP',
      cardAmount: 1000,
      deductFromCash: true,
      cashCurrency: 'DOP',
      cashAmount: 1000,
      date: '2026-12-12',
    },
    {
      id: 'p2',
      type: 'card_payment',
      cardCurrency: 'DOP',
      cardAmount: 500,
      deductFromCash: false,
      date: '2026-12-12',
    },
  ];

  const { creditCard, cash } = partitionTransactionsByAccount(txs, 60);
  assertEqual(creditCard.count, 3); // c1, c2, external p2
  assertEqual(creditCard.spentDOP, 1500);
  assertEqual(creditCard.spentUSD, 10);
  assertEqual(creditCard.spentTotalDOP, 2100);

  assertEqual(cash.count, 2); // e1, deductFromCash p1
  assertEqual(cash.spentTotalDOP, 500); // p1 NOT counted as expense
  assertEqual(cash.cardPaymentsOutDOP, 1000);
});

// 11. Per-account free balance impact (Credit Card vs Cash)
await test('Impacto por cuenta en balance libre (Tarjeta vs Efectivo)', () => {
  const settings = { ...DEFAULT_SETTINGS, exchangeRate: 60 };
  const txs = [
    { id: 'c1', type: 'expense', account: 'credit_card', currency: 'DOP', amount: 650, categoryId: 'cat-imprevistos', date: '2026-12-16' },
    { id: 'c2', type: 'expense', account: 'credit_card', currency: 'DOP', amount: 400, categoryId: 'cat-libres', date: '2026-12-16' },
    { id: 'e1', type: 'expense', account: 'cash', currency: 'DOP', amount: 350, categoryId: 'cat-otros-efectivo', date: '2026-12-16' },
    { id: 'f1', type: 'expense', account: 'cash', currency: 'DOP', amount: 5000, categoryId: 'cat-familia', date: '2026-12-16' },
  ];
  const plan = computeMonthlyPlan(txs, DEFAULT_CATEGORIES, settings, '2026-12');
  assertEqual(plan.fixedCardTotalCount, 6);
  assertEqual(plan.fixedTransferTotalCount, 1);
  assertEqual(plan.fixedTransferCoveredCount, 1);
  assertEqual(plan.cardFreeImpactDOP, 1050);
  assertEqual(plan.cashFreeImpactDOP, 350);
  assertEqual(plan.discretionaryBudgetDOP - plan.cardFreeImpactDOP - plan.cashFreeImpactDOP, plan.discretionaryRemainingDOP);
  assertEqual(plan.discretionaryRemainingDOP, 8776.5);
});

// 12. Extra income accumulation & Ahorro calculation
await test('Ingresos extra acumulativos y cálculo de Ahorro en Resumen', () => {
  const settings = { ...DEFAULT_SETTINGS, exchangeRate: 60 };
  const txs = [
    { id: 'i1', type: 'income', account: 'extra_income', currency: 'DOP', amount: 5000, categoryId: 'cat-extra', date: '2026-12-10', note: 'Bono' },
    { id: 'i2', type: 'income', account: 'extra_income', currency: 'DOP', amount: 2500, categoryId: 'cat-extra', date: '2026-12-12', note: 'Venta' },
    { id: 'c1', type: 'expense', account: 'credit_card', currency: 'DOP', amount: 3000, categoryId: 'cat-gym', date: '2026-12-12' },
    { id: 'e1', type: 'expense', account: 'cash', currency: 'DOP', amount: 5000, categoryId: 'cat-familia', date: '2026-12-12' },
  ];

  // 1) Before closing card cycle: cash affects Ahorro immediately, open card spend does NOT
  const openCyclePlan = computeMonthlyPlan(txs, DEFAULT_CATEGORIES, settings, '2026-12');
  assertEqual(openCyclePlan.salaryDOP, 74553);
  assertEqual(openCyclePlan.extraIncomeDOP, 7500);
  assertEqual(openCyclePlan.totalIncomeMonthDOP, 82053);
  assertEqual(openCyclePlan.closedCardCycleDOP, 0);
  assertEqual(openCyclePlan.monthTransferSpentTotalDOP, 5000);
  // 74,553 + 7,500 - 0 (open card) - 5,000 (cash) = 77,053
  assertEqual(openCyclePlan.currentSavingsDOP, 77053);

  // 2) After closing card cycle (3,000 DOP transported): Ahorro subtracts closedCardCycleDOP
  const closedCyclePlan = computeMonthlyPlan(
    txs,
    DEFAULT_CATEGORIES,
    { ...settings, closedCardCycleDOP: 3000 },
    '2026-12'
  );
  assertEqual(closedCyclePlan.closedCardCycleDOP, 3000);
  // 74,553 + 7,500 - 3,000 - 5,000 = 74,053
  assertEqual(closedCyclePlan.currentSavingsDOP, 74053);

  // extra_income must not leak into Efectivo or Tarjeta de Crédito tabs
  const { creditCard, cash } = partitionTransactionsByAccount(txs, 60);
  assertEqual(creditCard.count, 1);
  assertEqual(cash.count, 1);
});

// 13. Closing credit card cycle resets fixed card items in Resumen while keeping cash items & closed total
await test('Cerrar Ciclo restablece fijos de tarjeta en Resumen y conserva Aporte Familiar', () => {
  const settings = { ...DEFAULT_SETTINGS, exchangeRate: 60, closedCardCycleDOP: 2300 };
  const txs = [
    { id: 'c1', type: 'expense', account: 'credit_card', currency: 'DOP', amount: 1300, categoryId: 'cat-celular', date: '2026-12-10', cycleClosed: true },
    { id: 'c2', type: 'expense', account: 'credit_card', currency: 'DOP', amount: 1000, categoryId: 'cat-transporte', date: '2026-12-11', cycleClosed: true },
    { id: 'e1', type: 'expense', account: 'cash', currency: 'DOP', amount: 5000, categoryId: 'cat-familia', date: '2026-12-12' },
  ];

  const plan = computeMonthlyPlan(txs, DEFAULT_CATEGORIES, settings, '2026-12');
  const celular = plan.fixedItems.find((f) => f.category.id === 'cat-celular');
  const transporte = plan.fixedItems.find((f) => f.category.id === 'cat-transporte');
  const familia = plan.fixedItems.find((f) => f.category.id === 'cat-familia');

  assertEqual(celular.status, 'pending');
  assertEqual(celular.spentDOP, 0);
  assertEqual(transporte.status, 'pending');
  assertEqual(transporte.spentDOP, 0);
  assertEqual(familia.status, 'covered');
  assertEqual(plan.fixedCoveredCount, 1);
  assertEqual(plan.closedCardCycleDOP, 2300);
  assertEqual(plan.currentSavingsDOP, 67253); // 74553 - 2300 - 5000
});

// 14. Credit card 30,500 DOP limit, visual alerts (warning/danger/exceeded), and Fijos/Libres/Imprevistos breakdown
await test('Límite 30,500 DOP en Tarjeta, alertas visuales y desglose Fijos/Libres/Imprevistos', () => {
  const settings = { ...DEFAULT_SETTINGS, exchangeRate: 60 };

  // < 70% -> ok
  const okTxs = [
    { id: '1', type: 'expense', account: 'credit_card', currency: 'DOP', amount: 10000, categoryId: 'cat-transporte' },
    { id: '2', type: 'expense', account: 'cash', currency: 'DOP', amount: 5000, categoryId: 'cat-familia' }, // cash ignored
    { id: '3', type: 'expense', account: 'credit_card', currency: 'DOP', amount: 8000, categoryId: 'cat-gym', cycleClosed: true }, // closed ignored
  ];
  const sOk = computeCardCycleSummary(okTxs, DEFAULT_CATEGORIES, settings);
  assertEqual(sOk.limitDOP, 30500);
  assertEqual(sOk.totalDOP, 10000);
  assertEqual(sOk.alertLevel, 'ok');

  // >= 70% -> warning (21,500 = 70.49%)
  const warnTxs = [
    { id: '1', type: 'expense', account: 'credit_card', currency: 'DOP', amount: 3200, categoryId: 'cat-salon' },
    { id: '2', type: 'expense', account: 'credit_card', currency: 'DOP', amount: 1300, categoryId: 'cat-celular' },
    { id: '3', type: 'expense', account: 'credit_card', currency: 'DOP', amount: 3000, categoryId: 'cat-gym' },
    { id: '4', type: 'expense', account: 'credit_card', currency: 'DOP', amount: 8000, categoryId: 'cat-transporte' },
    { id: '5', type: 'expense', account: 'credit_card', currency: 'DOP', amount: 6000, categoryId: 'cat-pareja' },
  ];
  const sWarn = computeCardCycleSummary(warnTxs, DEFAULT_CATEGORIES, settings);
  assertEqual(sWarn.totalDOP, 21500);
  assertEqual(sWarn.fixedDOP, 21500);
  assertEqual(sWarn.alertLevel, 'warning');

  // >= 90% -> danger (21,500 fixed + 4,500 libres + 2,000 imprevistos = 28,000 = 91.8%)
  const dangerTxs = [
    ...warnTxs,
    { id: '6', type: 'expense', account: 'credit_card', currency: 'DOP', amount: 4500, categoryId: 'cat-libres' },
    { id: '7', type: 'expense', account: 'credit_card', currency: 'DOP', amount: 2000, categoryId: 'cat-imprevistos' },
  ];
  const sDanger = computeCardCycleSummary(dangerTxs, DEFAULT_CATEGORIES, settings);
  assertEqual(sDanger.totalDOP, 28000);
  assertEqual(sDanger.fixedDOP, 21500);
  assertEqual(sDanger.libresDOP, 4500);
  assertEqual(sDanger.imprevistosDOP, 2000);
  assertEqual(sDanger.alertLevel, 'danger');

  // >= 100% -> exceeded (adding 50 USD = 3,000 DOP -> 31,000)
  const excTxs = [
    ...dangerTxs,
    { id: '8', type: 'expense', account: 'credit_card', currency: 'USD', amount: 50, categoryId: 'cat-libres' },
  ];
  const sExc = computeCardCycleSummary(excTxs, DEFAULT_CATEGORIES, settings);
  assertEqual(sExc.totalDOP, 31000);
  assertEqual(sExc.remainingDOP, -500);
  assertEqual(sExc.alertLevel, 'exceeded');
});

// 15. Cash 6,500 DOP limit & visual alerts
await test('Límite 6,500 DOP en Efectivo y alertas visuales', () => {
  const settings = { ...DEFAULT_SETTINGS, exchangeRate: 60 };

  const okCash = [{ id: '1', type: 'expense', account: 'cash', currency: 'DOP', amount: 1500, date: '2026-12-10' }];
  const cOk = computeCashMonthSummary(okCash, settings, '2026-12');
  assertEqual(cOk.limitDOP, 6500);
  assertEqual(cOk.alertLevel, 'ok');

  // 5,000 = 76.92% -> warning
  const warnCash = [{ id: '1', type: 'expense', account: 'cash', currency: 'DOP', amount: 5000, date: '2026-12-10' }];
  const cWarn = computeCashMonthSummary(warnCash, settings, '2026-12');
  assertEqual(cWarn.alertLevel, 'warning');
  assertEqual(cWarn.remainingDOP, 1500);

  // 6,000 = 92.31% -> danger
  const dangerCash = [...warnCash, { id: '2', type: 'expense', account: 'cash', currency: 'DOP', amount: 1000, date: '2026-12-11' }];
  const cDanger = computeCashMonthSummary(dangerCash, settings, '2026-12');
  assertEqual(cDanger.alertLevel, 'danger');
  assertEqual(cDanger.remainingDOP, 500);

  // 6,800 = 104.62% -> exceeded
  const excCash = [...dangerCash, { id: '3', type: 'expense', account: 'cash', currency: 'DOP', amount: 800, date: '2026-12-12' }];
  const cExc = computeCashMonthSummary(excCash, settings, '2026-12');
  assertEqual(cExc.alertLevel, 'exceeded');
  assertEqual(cExc.remainingDOP, -300);
});

// 16. Pending fixed payments strip (Option #1): disappears on cover, returns on cycle close
await test('Pendientes del ciclo: desaparecen al cubrir y regresan al cerrar ciclo', () => {
  const settings = { ...DEFAULT_SETTINGS, exchangeRate: 60 };

  // Start: 3 card exact pending (Celular, Gimnasio, Netflix) + 1 cash pending (Aporte Familiar)
  const card0 = computeCardCycleSummary([], DEFAULT_CATEGORIES, settings);
  const cash0 = computeCashMonthSummary([], settings, '2026-12', DEFAULT_CATEGORIES);
  assertEqual(card0.pendingExactFixed.length, 3);
  assertEqual(card0.allExactFixedCovered, false);
  assertEqual(cash0.pendingExactFixed.length, 1);
  assertEqual(cash0.pendingExactFixed[0].id, 'cat-familia');

  // Cover all 3 card fixed + Aporte Familiar
  const txs = [
    { id: '1', type: 'expense', account: 'credit_card', currency: 'DOP', amount: 1300, categoryId: 'cat-celular', date: '2026-12-10' },
    { id: '2', type: 'expense', account: 'credit_card', currency: 'DOP', amount: 3000, categoryId: 'cat-gym', date: '2026-12-10' },
    { id: '3', type: 'expense', account: 'credit_card', currency: 'USD', amount: 10, categoryId: 'cat-netflix', date: '2026-12-10' },
    { id: '4', type: 'expense', account: 'cash', currency: 'DOP', amount: 5000, categoryId: 'cat-familia', date: '2026-12-10' },
  ];
  const card1 = computeCardCycleSummary(txs, DEFAULT_CATEGORIES, settings);
  const cash1 = computeCashMonthSummary(txs, settings, '2026-12', DEFAULT_CATEGORIES);
  assertEqual(card1.pendingExactFixed.length, 0);
  assertEqual(card1.allExactFixedCovered, true);
  assertEqual(cash1.pendingExactFixed.length, 0);
  assertEqual(cash1.allExactFixedCovered, true);

  // Close card cycle: all 3 card pending reappear, cash remains covered
  const closedTxs = txs.map((t) => (t.account === 'credit_card' ? { ...t, cycleClosed: true } : t));
  const card2 = computeCardCycleSummary(closedTxs, DEFAULT_CATEGORIES, settings);
  const cash2 = computeCashMonthSummary(closedTxs, settings, '2026-12', DEFAULT_CATEGORIES);
  assertEqual(card2.pendingExactFixed.length, 3);
  assertEqual(cash2.pendingExactFixed.length, 0);
});

// 17. Reset from Resumen also resets Efectivo and preserves open credit card charges
await test('Restablecer desde Resumen limpia también Efectivo y preserva Tarjeta abierta', async () => {
  let memSettings = { ...DEFAULT_SETTINGS, closedCardCycleDOP: 2000, exchangeRate: 60 };
  let memCategories = [...DEFAULT_CATEGORIES];
  let memTemplates = [];
  let memTxs = [
    { id: 'c1', type: 'expense', account: 'cash', currency: 'DOP', amount: 5000, categoryId: 'cat-familia', date: '2026-12-05' },
    { id: 'c2', type: 'expense', account: 'cash', currency: 'DOP', amount: 450, categoryId: 'cat-otros-efectivo', date: '2026-12-06' },
    { id: 'c3', type: 'expense', currency: 'DOP', amount: 200, date: '2026-12-07' },
    { id: 'e1', type: 'income', account: 'extra_income', currency: 'DOP', amount: 1500, categoryId: 'cat-extra', date: '2026-12-08' },
    { id: 'cc-closed', type: 'expense', account: 'credit_card', currency: 'DOP', amount: 2000, categoryId: 'cat-gym', date: '2026-12-02', cycleClosed: true },
    { id: 'cc-open', type: 'expense', account: 'credit_card', currency: 'DOP', amount: 1300, categoryId: 'cat-celular', date: '2026-12-10' },
  ];

  const memRepo = {
    async loadAll() {
      return {
        settings: { ...memSettings },
        categories: [...memCategories],
        templates: [...memTemplates],
        transactions: [...memTxs],
      };
    },
    async saveSettings(s) { memSettings = { ...s }; },
    async addTransaction(tx) { memTxs.push(tx); },
    async updateTransaction(tx) { memTxs = memTxs.map((t) => (t.id === tx.id ? tx : t)); },
    async deleteTransaction(id) { memTxs = memTxs.filter((t) => t.id !== id); },
    async saveCategory(c) { memCategories.push(c); },
    async deleteCategory(id) { memCategories = memCategories.filter((c) => c.id !== id); },
    async saveTemplate(tpl) { memTemplates.push(tpl); },
    async deleteTemplate(id) { memTemplates = memTemplates.filter((t) => t.id !== id); },
    async importAll() {},
    async resetAll() { memTxs = []; },
  };

  const store = new FinanceStore(memRepo);
  await store.init();
  store.state.activeMonth = '2026-12';
  await store.resetMonthlySummary();

  assertEqual(store.state.transactions.length, 1);
  assertEqual(store.state.transactions[0].id, 'cc-open');
  assertEqual(store.state.settings.closedCardCycleDOP, 0);

  const partitioned = partitionTransactionsByAccount(store.state.transactions, 60);
  assertEqual(partitioned.cash.count, 0);
  assertEqual(partitioned.cash.spentTotalDOP, 0);
  assertEqual(partitioned.creditCard.count, 1);
  assertEqual(partitioned.creditCard.spentTotalDOP, 1300);

  const cashSummary = computeCashMonthSummary(store.state.transactions, store.state.settings, '2026-12', DEFAULT_CATEGORIES);
  assertEqual(cashSummary.totalDOP, 0);
  assertEqual(cashSummary.pendingExactFixed.length, 1);
  assertEqual(cashSummary.pendingExactFixed[0].id, 'cat-familia');

  const plan = computeMonthlyPlan(store.state.transactions, DEFAULT_CATEGORIES, store.state.settings, '2026-12');
  assertEqual(plan.extraIncomeDOP, 0);
  assertEqual(plan.closedCardCycleDOP, 0);
  assertEqual(plan.monthTransferSpentTotalDOP, 0);
  assertEqual(plan.currentSavingsDOP, 74553);
});

const passed = results.filter((r) => r.ok).length;
const failed = results.length - passed;
const summaryEl = document.getElementById('summary');
summaryEl.className = `summary ${failed === 0 ? 'pass' : 'fail'}`;
summaryEl.textContent = `${passed} de ${results.length} pruebas pasaron (${failed} fallos)`;

const resultsEl = document.getElementById('results');
resultsEl.innerHTML = results
  .map(
    (r) => `
    <div class="case ${r.ok ? 'pass' : 'fail'}">
      <strong>${r.name}</strong>
      ${r.error ? `<div class="err">${r.error}</div>` : ''}
    </div>
  `
  )
  .join('');
