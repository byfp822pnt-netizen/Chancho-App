import { FinanceRepository } from './repository.js';
import { DEFAULT_CATEGORIES, DEFAULT_SETTINGS } from './defaults.js';

const DEFAULT_DB_NAME = 'finanzas-maria-db';
const DB_VERSION = 6;

const STORES = {
  SETTINGS: 'settings',
  CATEGORIES: 'categories',
  TEMPLATES: 'templates',
  TRANSACTIONS: 'transactions',
};

function requestToPromise(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('IndexedDB request failed'));
  });
}

function transactionDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
  });
}

export class IndexedDbRepository extends FinanceRepository {
  constructor(dbName = DEFAULT_DB_NAME) {
    super();
    this.dbName = dbName;
    this.db = null;
  }

  async init() {
    if (this.db) return this.db;

    this.db = await new Promise((resolve, reject) => {
      const req = indexedDB.open(this.dbName, DB_VERSION);

      req.onupgradeneeded = (event) => {
        const db = event.target.result;
        const upgradeTx = event.target.transaction;

        if (!db.objectStoreNames.contains(STORES.SETTINGS)) {
          db.createObjectStore(STORES.SETTINGS, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORES.CATEGORIES)) {
          db.createObjectStore(STORES.CATEGORIES, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORES.TEMPLATES)) {
          db.createObjectStore(STORES.TEMPLATES, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORES.TRANSACTIONS)) {
          const txStore = db.createObjectStore(STORES.TRANSACTIONS, { keyPath: 'id' });
          txStore.createIndex('date', 'date', { unique: false });
          txStore.createIndex('createdAt', 'createdAt', { unique: false });
        }

        // Migration v1 -> v2: re-seed María's 7 fixed + discretionary categories
        if (event.oldVersion > 0 && event.oldVersion < 2 && upgradeTx) {
          upgradeTx.objectStore(STORES.CATEGORIES).clear();
        }

        // Migration v2 -> v3: consolidate non-essential categories to Libres & Imprevistos
        if (event.oldVersion > 0 && event.oldVersion < 3 && upgradeTx) {
          const catStore = upgradeTx.objectStore(STORES.CATEGORIES);
          const legacyIds = new Set(['cat-salidas', 'cat-compras', 'cat-other-exp']);
          for (const oldId of legacyIds) {
            catStore.delete(oldId);
          }
          for (const cat of DEFAULT_CATEGORIES) {
            if (cat.id === 'cat-libres' || cat.id === 'cat-imprevistos') {
              catStore.put({ ...cat });
            }
          }

          const txStore = upgradeTx.objectStore(STORES.TRANSACTIONS);
          txStore.openCursor().onsuccess = (ev) => {
            const cursor = ev.target.result;
            if (!cursor) return;
            const val = cursor.value;
            if (val && legacyIds.has(val.categoryId)) {
              cursor.update({ ...val, categoryId: 'cat-libres' });
            }
            cursor.continue();
          };
        }

        // Migration v3 -> v4: Libre/Imprevisto singular + lightning icon + cumulative Transporte/Pareja on card
        if (event.oldVersion > 0 && event.oldVersion < 4 && upgradeTx) {
          const catStore = upgradeTx.objectStore(STORES.CATEGORIES);
          const v4Ids = new Set(['cat-libres', 'cat-imprevistos', 'cat-transporte', 'cat-pareja']);
          for (const cat of DEFAULT_CATEGORIES) {
            if (v4Ids.has(cat.id)) {
              catStore.put({ ...cat });
            }
          }
        }

        // Migration v4 -> v5: Salón de Belleza is cumulative
        if (event.oldVersion > 0 && event.oldVersion < 5 && upgradeTx) {
          const catStore = upgradeTx.objectStore(STORES.CATEGORIES);
          const salon = DEFAULT_CATEGORIES.find((c) => c.id === 'cat-salon');
          if (salon) catStore.put({ ...salon });
        }

        // Migration v5 -> v6: update card limit to 30,500 DOP and add cash limit 6,500 DOP
        if (event.oldVersion > 0 && event.oldVersion < 6 && upgradeTx) {
          const settingsStore = upgradeTx.objectStore(STORES.SETTINGS);
          settingsStore.get('singleton').onsuccess = (ev) => {
            const cur = ev.target.result;
            if (cur) {
              settingsStore.put({
                ...cur,
                cardSpendingLimitDOP: 30500,
                cashSpendingLimitDOP: 6500,
              });
            }
          };
        }
      };

      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => {
          db.close();
          this.db = null;
        };
        resolve(db);
      };
      req.onerror = () => reject(req.error || new Error('No se pudo abrir IndexedDB'));
    });

    await this.#seedIfEmpty();
    return this.db;
  }

  async #seedIfEmpty() {
    const tx = this.db.transaction([STORES.SETTINGS, STORES.CATEGORIES], 'readwrite');
    const settingsStore = tx.objectStore(STORES.SETTINGS);
    const categoriesStore = tx.objectStore(STORES.CATEGORIES);

    const existingSettings = await requestToPromise(settingsStore.get('singleton'));
    if (!existingSettings) {
      settingsStore.put({ ...DEFAULT_SETTINGS });
    } else if (
      existingSettings.monthlySalaryDOP === undefined ||
      existingSettings.savingsGoalPct === undefined
    ) {
      settingsStore.put({
        ...DEFAULT_SETTINGS,
        ...existingSettings,
        monthlySalaryDOP: existingSettings.monthlySalaryDOP ?? DEFAULT_SETTINGS.monthlySalaryDOP,
        savingsGoalPct: existingSettings.savingsGoalPct ?? DEFAULT_SETTINGS.savingsGoalPct,
      });
    }

    const catCount = await requestToPromise(categoriesStore.count());
    if (catCount === 0) {
      for (const cat of DEFAULT_CATEGORIES) {
        categoriesStore.put({ ...cat });
      }
    }

    await transactionDone(tx);
  }

  async loadAll() {
    await this.init();
    const tx = this.db.transaction(
      [STORES.SETTINGS, STORES.CATEGORIES, STORES.TEMPLATES, STORES.TRANSACTIONS],
      'readonly'
    );

    const [settings, categories, templates, transactions] = await Promise.all([
      requestToPromise(tx.objectStore(STORES.SETTINGS).get('singleton')),
      requestToPromise(tx.objectStore(STORES.CATEGORIES).getAll()),
      requestToPromise(tx.objectStore(STORES.TEMPLATES).getAll()),
      requestToPromise(tx.objectStore(STORES.TRANSACTIONS).getAll()),
    ]);

    await transactionDone(tx);

    const sortedCategories = (categories || []).sort((a, b) => {
      const ao = Number.isFinite(a.sortOrder) ? a.sortOrder : 999;
      const bo = Number.isFinite(b.sortOrder) ? b.sortOrder : 999;
      if (ao !== bo) return ao - bo;
      return (a.name || '').localeCompare(b.name || '');
    });

    return {
      settings: { ...DEFAULT_SETTINGS, ...(settings || {}) },
      categories: sortedCategories,
      templates: templates || [],
      transactions: (transactions || []).sort((a, b) => {
        if (a.date !== b.date) return b.date.localeCompare(a.date);
        return (b.createdAt || 0) - (a.createdAt || 0);
      }),
    };
  }

  async saveSettings(settings) {
    await this.init();
    const tx = this.db.transaction(STORES.SETTINGS, 'readwrite');
    tx.objectStore(STORES.SETTINGS).put({ ...DEFAULT_SETTINGS, ...settings, id: 'singleton' });
    await transactionDone(tx);
  }

  async addTransaction(transaction) {
    await this.init();
    const tx = this.db.transaction(STORES.TRANSACTIONS, 'readwrite');
    tx.objectStore(STORES.TRANSACTIONS).put(transaction);
    await transactionDone(tx);
  }

  async updateTransaction(transaction) {
    await this.init();
    const tx = this.db.transaction(STORES.TRANSACTIONS, 'readwrite');
    tx.objectStore(STORES.TRANSACTIONS).put(transaction);
    await transactionDone(tx);
  }

  async deleteTransaction(id) {
    await this.init();
    const tx = this.db.transaction(STORES.TRANSACTIONS, 'readwrite');
    tx.objectStore(STORES.TRANSACTIONS).delete(id);
    await transactionDone(tx);
  }

  async saveCategory(category) {
    await this.init();
    const tx = this.db.transaction(STORES.CATEGORIES, 'readwrite');
    tx.objectStore(STORES.CATEGORIES).put(category);
    await transactionDone(tx);
  }

  async deleteCategory(id) {
    await this.init();
    const tx = this.db.transaction(STORES.CATEGORIES, 'readwrite');
    tx.objectStore(STORES.CATEGORIES).delete(id);
    await transactionDone(tx);
  }

  async saveTemplate(template) {
    await this.init();
    const tx = this.db.transaction(STORES.TEMPLATES, 'readwrite');
    tx.objectStore(STORES.TEMPLATES).put(template);
    await transactionDone(tx);
  }

  async deleteTemplate(id) {
    await this.init();
    const tx = this.db.transaction(STORES.TEMPLATES, 'readwrite');
    tx.objectStore(STORES.TEMPLATES).delete(id);
    await transactionDone(tx);
  }

  async importAll(payload) {
    await this.init();
    const tx = this.db.transaction(
      [STORES.SETTINGS, STORES.CATEGORIES, STORES.TEMPLATES, STORES.TRANSACTIONS],
      'readwrite'
    );

    const settingsStore = tx.objectStore(STORES.SETTINGS);
    const categoriesStore = tx.objectStore(STORES.CATEGORIES);
    const templatesStore = tx.objectStore(STORES.TEMPLATES);
    const txStore = tx.objectStore(STORES.TRANSACTIONS);

    settingsStore.clear();
    categoriesStore.clear();
    templatesStore.clear();
    txStore.clear();

    settingsStore.put({ ...DEFAULT_SETTINGS, ...payload.settings, id: 'singleton' });
    for (const cat of payload.categories) categoriesStore.put(cat);
    for (const tpl of payload.templates) templatesStore.put(tpl);
    for (const item of payload.transactions) txStore.put(item);

    await transactionDone(tx);
  }

  async resetAll() {
    await this.init();
    const tx = this.db.transaction(
      [STORES.SETTINGS, STORES.CATEGORIES, STORES.TEMPLATES, STORES.TRANSACTIONS],
      'readwrite'
    );

    tx.objectStore(STORES.SETTINGS).clear();
    tx.objectStore(STORES.CATEGORIES).clear();
    tx.objectStore(STORES.TEMPLATES).clear();
    tx.objectStore(STORES.TRANSACTIONS).clear();

    tx.objectStore(STORES.SETTINGS).put({ ...DEFAULT_SETTINGS });
    for (const cat of DEFAULT_CATEGORIES) {
      tx.objectStore(STORES.CATEGORIES).put({ ...cat });
    }

    await transactionDone(tx);
  }
}
