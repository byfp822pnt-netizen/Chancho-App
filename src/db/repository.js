/**
 * Abstract FinanceRepository contract.
 * Decouples UI/state from IndexedDB so a cloud sync adapter can be plugged in later.
 */
export class FinanceRepository {
  async init() {
    throw new Error('Not implemented: init');
  }

  async loadAll() {
    throw new Error('Not implemented: loadAll');
  }

  async saveSettings(_settings) {
    throw new Error('Not implemented: saveSettings');
  }

  async addTransaction(_tx) {
    throw new Error('Not implemented: addTransaction');
  }

  async updateTransaction(_tx) {
    throw new Error('Not implemented: updateTransaction');
  }

  async deleteTransaction(_id) {
    throw new Error('Not implemented: deleteTransaction');
  }

  async saveCategory(_category) {
    throw new Error('Not implemented: saveCategory');
  }

  async deleteCategory(_id) {
    throw new Error('Not implemented: deleteCategory');
  }

  async saveTemplate(_template) {
    throw new Error('Not implemented: saveTemplate');
  }

  async deleteTemplate(_id) {
    throw new Error('Not implemented: deleteTemplate');
  }

  async importAll(_payload) {
    throw new Error('Not implemented: importAll');
  }

  async resetAll() {
    throw new Error('Not implemented: resetAll');
  }
}
