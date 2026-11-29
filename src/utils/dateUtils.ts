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
