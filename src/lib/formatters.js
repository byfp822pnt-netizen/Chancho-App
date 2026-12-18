/**
 * Formatting helpers for Finanzas María.
 * All date parsing uses local calendar arithmetic (never UTC Date('YYYY-MM-DD')).
 */

const MONTH_NAMES_ES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];

const MONTH_SHORT_ES = [
  'ene', 'feb', 'mar', 'abr', 'may', 'jun',
  'jul', 'ago', 'sep', 'oct', 'nov', 'dic',
];

const WEEKDAY_SHORT_ES = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

export function round2(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

export function formatMoney(amount, currency = 'DOP', options = {}) {
  const num = round2(amount);
  const abs = Math.abs(num);
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(abs);

  const prefix = currency === 'USD' ? 'US$' : 'RD$';
  const sign = num < 0 ? '-' : options.showPlus && num > 0 ? '+' : '';
  return `${sign}${prefix}${formatted}`;
}

export function formatCompactRate(rate) {
  const num = round2(rate);
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

export function toLocalDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function toMonthKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function parseLocalDate(dateStr) {
  if (typeof dateStr !== 'string') return new Date();
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return new Date();
  const [y, m, d] = parts;
  return new Date(y, m - 1, d);
}

export function formatMonthLabel(monthKey) {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m || m < 1 || m > 12) return monthKey;
  return `${MONTH_NAMES_ES[m - 1]} ${y}`;
}

export function shiftMonthKey(monthKey, delta) {
  const [y, m] = monthKey.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return toMonthKey(d);
}

export function formatShortDate(dateStr) {
  const d = parseLocalDate(dateStr);
  return `${d.getDate()} ${MONTH_SHORT_ES[d.getMonth()]}`;
}

export function formatGroupDateLabel(dateStr, todayKey = toLocalDateKey()) {
  if (dateStr === todayKey) return 'Hoy';
  const today = parseLocalDate(todayKey);
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (dateStr === toLocalDateKey(yesterday)) return 'Ayer';

  const d = parseLocalDate(dateStr);
  const wd = WEEKDAY_SHORT_ES[d.getDay()];
  return `${wd}, ${d.getDate()} ${MONTH_SHORT_ES[d.getMonth()]}`;
}

export function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function generateId(prefix = 'tx') {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}
