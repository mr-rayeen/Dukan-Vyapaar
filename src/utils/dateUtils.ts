/**
 * Helper utilities for grouping bills, payments, or transactions by local calendar date (YYYY-MM-DD)
 * and formatting date headers consistently across all views.
 */

export const getLocalDateKey = (isoStr: string | undefined | null): string => {
  if (!isoStr) return 'unknown';
  const d = new Date(isoStr);
  if (isNaN(d.getTime())) return 'unknown';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
};

export const formatDateGroupHeader = (dateKey: string, lang: 'hi' | 'en'): string => {
  if (!dateKey || dateKey === 'unknown') {
    return lang === 'hi' ? 'अन्य तारीख' : 'Unknown Date';
  }
  const todayKey = getLocalDateKey(new Date().toISOString());
  const yest = new Date();
  yest.setDate(yest.getDate() - 1);
  const yesterdayKey = getLocalDateKey(yest.toISOString());

  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  const formatted = dt.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const weekday = dt.toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', {
    weekday: 'short',
  });

  if (dateKey === todayKey) {
    return lang === 'hi' ? `आज (Today) • ${formatted}` : `Today • ${formatted}`;
  }
  if (dateKey === yesterdayKey) {
    return lang === 'hi' ? `कल (Yesterday) • ${formatted}` : `Yesterday • ${formatted}`;
  }
  return `${formatted} (${weekday})`;
};

export const getTodayDateInput = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
};

export const isNotTodayDateInput = (dateKey: string | undefined | null): boolean => {
  if (!dateKey) return false;
  return dateKey !== getTodayDateInput();
};

export const formatShortDisplayDate = (dateKey: string): string => {
  if (!dateKey) return '';
  const parts = dateKey.split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return dateKey;
  const [y, m, d] = parts;
  const dt = new Date(y, (m || 1) - 1, d || 1);
  return dt.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

export const dateInputToIso = (dateKey: string, referenceIso?: string): string => {
  const todayKey = getTodayDateInput();
  if (!dateKey) {
    return referenceIso || new Date().toISOString();
  }
  if (referenceIso && getLocalDateKey(referenceIso) === dateKey) {
    return referenceIso;
  }
  if (dateKey === todayKey && !referenceIso) {
    return new Date().toISOString();
  }
  const [y, m, d] = dateKey.split('-').map(Number);
  const refDate = referenceIso ? new Date(referenceIso) : new Date();
  const validRef = !isNaN(refDate.getTime()) ? refDate : new Date();
  const combined = new Date(
    y,
    (m || 1) - 1,
    d || 1,
    validRef.getHours(),
    validRef.getMinutes(),
    validRef.getSeconds()
  );
  return isNaN(combined.getTime()) ? new Date().toISOString() : combined.toISOString();
};

