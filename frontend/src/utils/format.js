const inr = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

/** Format a number (or MySQL DECIMAL string) as INR, e.g. ₹12,500. */
export function formatINR(value) {
  const n = Number(value);
  return inr.format(Number.isFinite(n) ? n : 0);
}

/** Signed amount for transaction lists: +₹50,000 / −₹1,200. */
export function formatSignedINR(value, type) {
  const sign = type === 'income' ? '+' : '−';
  return `${sign}${formatINR(Math.abs(Number(value) || 0))}`;
}

export function formatDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value).slice(0, 10);
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

/** 'YYYY-MM' for the current month (local time). */
export function currentMonth() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** 'YYYY-MM-DD' for today (local time) — default transaction date. */
export function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** '2026-12' -> 'Dec 2026'; passes through anything unrecognised. */
export function monthLabel(month) {
  if (!month) return '';
  const [y, m] = String(month).split('-').map(Number);
  if (!y || !m) return String(month);
  return new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
}

export function clampPercent(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.min(100, Math.max(0, n));
}

/** Human-readable message from an Axios error. */
export function errorMessage(err, fallback = 'Something went wrong. Please try again.') {
  return (
    err?.response?.data?.error?.message ||
    err?.response?.data?.message ||
    (typeof err?.response?.data?.error === 'string' ? err.response.data.error : null) ||
    (err?.code === 'ERR_NETWORK' ? 'Could not reach the server. Is the backend running?' : null) ||
    fallback
  );
}
