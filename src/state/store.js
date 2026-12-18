import { DEFAULT_SETTINGS } from '../db/defaults.js';
import { formatMoney, generateId, round2, toLocalDateKey, toMonthKey } from '../lib/formatters.js';

function isOpenCreditCardTransaction(tx) {
  if (!tx || tx.cycleClosed) return false;
  if (tx.type === 'card_payment') return !tx.deductFromCash;
  if (tx.type === 'currency_exchange') return false;
  return tx.account === 'credit_card';
}

function isCashTabTransaction(tx) {
  if (!tx) return false;
  if (tx.account === 'extra_income') return false;
  if (tx.type === 'card_payment') return Boolean(tx.deductFromCash);
  if (tx.type === 'currency_exchange') return true;
  return tx.account !== 'credit_card';
}

/**
 * Reactive application store backed by a FinanceRepository.
 */
export class FinanceStore {
  constructor(repository) {
    this.repo = repository;
    this.listeners = new Set();
    this.toastTimer = null;

    this.state = {
      ready: false,
      activeTab: 'home', // 'home' | 'history' | 'plan' | 'settings'
      activeMonth: toMonthKey(),
      settings: { ...DEFAULT_SETTINGS },
      categories: [],
      templates: [],
      transactions: [],
      toast: null, // { message, undoAction? }
    };
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  #notify() {
    for (const fn of this.listeners) {
      fn(this.state);
    }
  }

  applyTheme(theme = this.state.settings.theme) {
    const root = document.documentElement;
    let resolved = theme;
    if (theme === 'system') {
      const prefersDark =
        typeof window !== 'undefined' &&
        window.matchMedia &&
        window.matchMedia('(prefers-color-scheme: dark)').matches;
      resolved = prefersDark ? 'dark' : 'light';
    }
    root.setAttribute('data-theme', resolved === 'dark' ? 'dark' : 'light');
  }

  async init() {
    const data = await this.repo.loadAll();
    this.state = {
      ...this.state,
      ready: true,
      settings: data.settings,
      categories: data.categories,
      templates: data.templates,
      transactions: data.transactions,
    };
    this.applyTheme(this.state.settings.theme);
    this.#notify();
  }

  setActiveTab(tab) {
    if (this.state.activeTab === tab) return;
    this.state = { ...this.state, activeTab: tab };
    this.#notify();
  }

  setActiveMonth(monthKey) {
    this.state = { ...this.state, activeMonth: monthKey };
    this.#notify();
  }

  showToast(message, undoAction = null) {
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.state = { ...this.state, toast: { message, undoAction } };
    this.#notify();

    this.toastTimer = setTimeout(() => {
      this.dismissToast();
    }, 4500);
  }

  dismissToast() {
    if (this.toastTimer) {
      clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
    if (!this.state.toast) return;
    this.state = { ...this.state, toast: null };
    this.#notify();
  }

  async updateSettings(partial) {
    const next = { ...this.state.settings, ...partial, id: 'singleton' };
    await this.repo.saveSettings(next);
    this.state = { ...this.state, settings: next };
    this.applyTheme(next.theme);
    this.#notify();
  }

  async addTransaction(txInput, options = {}) {
    const tx = {
      id: generateId('tx'),
      createdAt: Date.now(),
      date: toLocalDateKey(),
      note: '',
      ...txInput,
    };
    await this.repo.addTransaction(tx);
    const transactions = [tx, ...this.state.transactions].sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
    this.state = { ...this.state, transactions };
    this.#notify();

    if (options.toastMessage) {
      this.showToast(options.toastMessage, options.allowUndo ? async () => {
        await this.deleteTransaction(tx.id, { silent: true });
      } : null);
    }
    return tx;
  }

  async updateTransaction(tx) {
    await this.repo.updateTransaction(tx);
    const transactions = this.state.transactions
      .map((item) => (item.id === tx.id ? tx : item))
      .sort((a, b) => {
        if (a.date !== b.date) return b.date.localeCompare(a.date);
        return (b.createdAt || 0) - (a.createdAt || 0);
      });
    this.state = { ...this.state, transactions };
    this.#notify();
    this.showToast('Movimiento actualizado');
  }

  async deleteTransaction(id, options = {}) {
    const existing = this.state.transactions.find((t) => t.id === id);
    if (!existing) return;

    await this.repo.deleteTransaction(id);
    const transactions = this.state.transactions.filter((t) => t.id !== id);
    this.state = { ...this.state, transactions };
    this.#notify();

    if (!options.silent) {
      this.showToast('Movimiento eliminado', async () => {
        await this.repo.addTransaction(existing);
        const restored = [existing, ...this.state.transactions].sort((a, b) => {
          if (a.date !== b.date) return b.date.localeCompare(a.date);
          return (b.createdAt || 0) - (a.createdAt || 0);
        });
        this.state = { ...this.state, transactions: restored };
        this.#notify();
      });
    }
  }

  async triggerTemplate(template) {
    const tx = await this.addTransaction(
      {
        type: template.type,
        account: template.account,
        currency: template.currency,
        amount: Number(template.amount),
        categoryId: template.categoryId,
        date: toLocalDateKey(),
        note: template.note || template.name,
      },
      {
        toastMessage: `Registrado: ${template.emoji || '⚡'} ${template.name}`,
        allowUndo: true,
      }
    );
    return tx;
  }

  async coverFixedCategory(fixedItem, activeMonth) {
    const cat = fixedItem.category;
    const todayKey = toLocalDateKey();
    const date = todayKey.startsWith(activeMonth) ? todayKey : `${activeMonth}-01`;
    const amount = fixedItem.pendingNative > 0 ? fixedItem.pendingNative : fixedItem.expectedAmount;

    return this.addTransaction(
      {
        type: 'expense',
        account: cat.defaultAccount || 'credit_card',
        currency: fixedItem.expectedCurrency || 'DOP',
        amount,
        categoryId: cat.id,
        date,
        note: cat.id === 'cat-transporte' ? 'Uber' : cat.name,
      },
      {
        toastMessage: `Cubierto: ${cat.emoji || '✅'} ${cat.name}`,
        allowUndo: true,
      }
    );
  }

  async saveCategory(category) {
    const item = {
      id: category.id || generateId('cat'),
      monthlyBudgetDOP: 0,
      ...category,
    };
    await this.repo.saveCategory(item);
    const exists = this.state.categories.some((c) => c.id === item.id);
    const categories = exists
      ? this.state.categories.map((c) => (c.id === item.id ? item : c))
      : [...this.state.categories, item];
    this.state = { ...this.state, categories };
    this.#notify();
    return item;
  }

  async deleteCategory(id) {
    const fallbackId = 'cat-libres';
    // Reassign transactions using this category if needed
    const affected = this.state.transactions.filter((t) => t.categoryId === id);
    for (const tx of affected) {
      const updated = { ...tx, categoryId: fallbackId };
      await this.repo.updateTransaction(updated);
    }

    await this.repo.deleteCategory(id);
    const categories = this.state.categories.filter((c) => c.id !== id);
    const transactions = this.state.transactions.map((t) =>
      t.categoryId === id ? { ...t, categoryId: fallbackId } : t
    );
    this.state = { ...this.state, categories, transactions };
    this.#notify();
    this.showToast('Categoría eliminada');
  }

  async saveTemplate(template) {
    const item = {
      id: template.id || generateId('tpl'),
      ...template,
    };
    await this.repo.saveTemplate(item);
    const exists = this.state.templates.some((t) => t.id === item.id);
    const templates = exists
      ? this.state.templates.map((t) => (t.id === item.id ? item : t))
      : [...this.state.templates, item];
    this.state = { ...this.state, templates };
    this.#notify();
    return item;
  }

  async deleteTemplate(id) {
    await this.repo.deleteTemplate(id);
    const templates = this.state.templates.filter((t) => t.id !== id);
    this.state = { ...this.state, templates };
    this.#notify();
    this.showToast('Plantilla eliminada');
  }

  async importBackup(payload) {
    await this.repo.importAll(payload);
    const data = await this.repo.loadAll();
    this.state = {
      ...this.state,
      settings: data.settings,
      categories: data.categories,
      templates: data.templates,
      transactions: data.transactions,
    };
    this.applyTheme(this.state.settings.theme);
    this.#notify();
    this.showToast('Respaldo restaurado correctamente');
  }

  async resetAll() {
    await this.repo.resetAll();
    const data = await this.repo.loadAll();
    this.state = {
      ...this.state,
      settings: data.settings,
      categories: data.categories,
      templates: data.templates,
      transactions: data.transactions,
    };
    this.applyTheme(this.state.settings.theme);
    this.#notify();
    this.showToast('Datos reiniciados en cero');
  }

  async closeCreditCardCycle() {
    const rate = Number(this.state.settings.exchangeRate) > 0
      ? Number(this.state.settings.exchangeRate)
      : 60;

    const openCardTxs = this.state.transactions.filter(
      (tx) =>
        tx &&
        !tx.cycleClosed &&
        (tx.account === 'credit_card' || (tx.type === 'card_payment' && !tx.deductFromCash))
    );

    let openCardTotalDOP = 0;
    for (const tx of openCardTxs) {
      if (tx.type === 'expense') {
        const amt = Number(tx.amount) || 0;
        openCardTotalDOP += tx.currency === 'USD' ? amt * rate : amt;
      }
    }
    openCardTotalDOP = round2(openCardTotalDOP);

    if (openCardTotalDOP <= 0) {
      this.showToast('No hay consumos en tarjeta para cerrar ciclo');
      return 0;
    }

    const closedIds = new Set(openCardTxs.map((tx) => tx.id));
    for (const tx of openCardTxs) {
      await this.repo.updateTransaction({ ...tx, cycleClosed: true });
    }

    const nextClosedTotal = round2((Number(this.state.settings.closedCardCycleDOP) || 0) + openCardTotalDOP);
    const nextSettings = {
      ...this.state.settings,
      closedCardCycleDOP: nextClosedTotal,
      id: 'singleton',
    };
    await this.repo.saveSettings(nextSettings);

    const transactions = this.state.transactions.map((tx) =>
      closedIds.has(tx.id) ? { ...tx, cycleClosed: true } : tx
    );

    this.state = {
      ...this.state,
      settings: nextSettings,
      transactions,
    };
    this.#notify();
    this.showToast(`Ciclo cerrado: ${formatMoney(openCardTotalDOP, 'DOP')} transportado a Resumen`);
    return openCardTotalDOP;
  }

  async resetMonthlySummary() {
    const toDelete = this.state.transactions.filter((tx) => tx && !isOpenCreditCardTransaction(tx));

    for (const tx of toDelete) {
      await this.repo.deleteTransaction(tx.id);
    }

    const deleteIds = new Set(toDelete.map((tx) => tx.id));
    const nextSettings = {
      ...this.state.settings,
      closedCardCycleDOP: 0,
      initialCashDOP: 0,
      initialCashUSD: 0,
      id: 'singleton',
    };
    await this.repo.saveSettings(nextSettings);

    this.state = {
      ...this.state,
      settings: nextSettings,
      transactions: this.state.transactions.filter((tx) => !deleteIds.has(tx.id)),
    };
    this.#notify();
    this.showToast('Resumen y gastos en efectivo restablecidos');
  }

  async resetCashExpenses() {
    const toDelete = this.state.transactions.filter((tx) => isCashTabTransaction(tx));

    if (toDelete.length === 0) {
      this.showToast('No hay gastos en efectivo para restablecer');
      return;
    }

    for (const tx of toDelete) {
      await this.repo.deleteTransaction(tx.id);
    }

    const deleteIds = new Set(toDelete.map((tx) => tx.id));
    this.state = {
      ...this.state,
      transactions: this.state.transactions.filter((tx) => !deleteIds.has(tx.id)),
    };
    this.#notify();
    this.showToast('Gastos en efectivo restablecidos');
  }
}
