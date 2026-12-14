// All business dates are India (Asia/Kolkata) calendar dates.
// A "dateKey" is a YYYY-MM-DD string in IST. A "monthKey" is {year, month} with month 1-12.

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

export function toDateKey(input = new Date()) {
  const shifted = new Date(new Date(input).getTime() + IST_OFFSET_MS);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseDateKey(dateKey) {
  if (typeof dateKey !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return null;
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return { year: y, month: m, day: d };
}

export function isValidDateKey(dateKey) {
  return parseDateKey(dateKey) !== null;
}

export function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function allDateKeysOfMonth(year, month) {
  const keys = [];
  const total = daysInMonth(year, month);
  for (let d = 1; d <= total; d++) {
    keys.push(`${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
  }
  return keys;
}

export function monthOfDateKey(dateKey) {
  const p = parseDateKey(dateKey);
  return p ? { year: p.year, month: p.month } : null;
}

export function monthKeyOf(year, month) {
  return `${year}-${String(month).padStart(2, '0')}`;
}

export function previousMonth(year, month) {
  return month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 };
}

export function nextMonth(year, month) {
  return month === 12 ? { year: year + 1, month: 1 } : { year, month: month + 1 };
}

export function monthIndex(year, month) {
  return year * 12 + month;
}

export function compareMonth(a, b) {
  return monthIndex(a.year, a.month) - monthIndex(b.year, b.month);
}

export function isCompletedMonth(year, month, todayKey = toDateKey()) {
  const today = monthOfDateKey(todayKey);
  return compareMonth({ year, month }, today) < 0;
}

export function currentMonth(todayKey = toDateKey()) {
  return monthOfDateKey(todayKey);
}

/** Parse ?month=&year= query values; returns null when invalid/missing. */
export function parseMonthQuery(query = {}) {
  const year = Number(query.year);
  const month = Number(query.month);
  if (!Number.isInteger(year) || !Number.isInteger(month)) return null;
  if (year < 2000 || year > 2100 || month < 1 || month > 12) return null;
  return { year, month };
}
