import { DEFAULT_SETTINGS } from '../db/defaults.js';
import { toLocalDateKey } from './formatters.js';

export const BACKUP_VERSION = 1;

export function buildBackupPayload({ settings, categories, templates, transactions }) {
  return {
    app: 'Chancho',
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    data: {
      settings: { ...DEFAULT_SETTINGS, ...settings, id: 'singleton' },
      categories: Array.isArray(categories) ? categories : [],
      templates: Array.isArray(templates) ? templates : [],
      transactions: Array.isArray(transactions) ? transactions : [],
    },
  };
}

export function validateBackupPayload(raw) {
  if (!raw || typeof raw !== 'object') {
    return { valid: false, error: 'El archivo no contiene un objeto JSON válido.' };
  }

  if (raw.version !== BACKUP_VERSION) {
    return {
      valid: false,
      error: `Versión de respaldo no compatible (recibido: ${String(raw.version)}).`,
    };
  }

  const data = raw.data;
  if (!data || typeof data !== 'object') {
    return { valid: false, error: 'Falta la sección "data" en el respaldo.' };
  }

  if (!data.settings || typeof data.settings !== 'object') {
    return { valid: false, error: 'Falta la configuración ("settings") en el respaldo.' };
  }

  if (!Array.isArray(data.categories) || !Array.isArray(data.templates) || !Array.isArray(data.transactions)) {
    return {
      valid: false,
      error: 'Las listas de categorías, plantillas o movimientos tienen formato inválido.',
    };
  }

  for (const cat of data.categories) {
    if (!cat || typeof cat.id !== 'string' || typeof cat.name !== 'string') {
      return { valid: false, error: 'Hay una categoría con formato inválido.' };
    }
  }

  for (const tx of data.transactions) {
    if (!tx || typeof tx.id !== 'string' || typeof tx.type !== 'string' || typeof tx.date !== 'string') {
      return { valid: false, error: 'Hay un movimiento con formato inválido.' };
    }
  }

  return {
    valid: true,
    payload: {
      settings: { ...DEFAULT_SETTINGS, ...data.settings, id: 'singleton' },
      categories: data.categories,
      templates: data.templates,
      transactions: data.transactions,
    },
  };
}

export function downloadBackupJson(state) {
  const payload = buildBackupPayload(state);
  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `finanzas-maria-respaldo-${toLocalDateKey()}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
