'use strict';

/** Pure finance helpers — no DB, no I/O. Unit-tested in tests/finance.test.js. */

function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

/** Coerce a MySQL DECIMAL (string) / number to a JS number, 0 if invalid. */
function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function percent(part, whole) {
  if (!whole || num(whole) === 0) return 0;
  return round2((num(part) / num(whole)) * 100);
}

/** Whole calendar months from `from` to `to` (can be <= 0 if past). */
function monthsBetween(from, to) {
  const a = new Date(from);
  const b = new Date(to);
  let months = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
  if (b.getDate() < a.getDate()) months -= 1;
  return months;
}

/**
 * Monthly saving needed to reach a goal by targetDate.
 * 0 if already reached; full remaining amount if due within a month / overdue.
 */
function requiredMonthlySaving({ targetAmount, currentAmount, targetDate, now = new Date() }) {
  const remaining = round2(num(targetAmount) - num(currentAmount));
  if (remaining <= 0) return 0;
  const months = monthsBetween(now, targetDate);
  if (months <= 0) return remaining;
  return round2(remaining / months);
}

/**
 * Goal status:
 * - completed: current >= target
 * - on_track: progress is at least the share of time elapsed since creation
 *   (or no creation date / target still comfortably ahead and some progress made)
 * - behind: otherwise
 * When createdAt is unknown we fall back to: behind only if target date passed.
 */
function goalStatus({ targetAmount, currentAmount, targetDate, createdAt, now = new Date() }) {
  const target = num(targetAmount);
  const current = num(currentAmount);
  if (target > 0 && current >= target) return 'completed';
  const targetTime = new Date(targetDate).getTime();
  if (Number.isNaN(targetTime)) return 'on_track';
  if (now.getTime() >= targetTime) return 'behind';
  if (createdAt) {
    const start = new Date(createdAt).getTime();
    if (!Number.isNaN(start) && targetTime > start) {
      const elapsedShare = Math.min(1, Math.max(0, (now.getTime() - start) / (targetTime - start)));
      const progressShare = target > 0 ? current / target : 0;
      // Small tolerance so a goal started today with 0 saved isn't instantly "behind".
      return progressShare + 0.02 >= elapsedShare ? 'on_track' : 'behind';
    }
  }
  return 'on_track';
}

function enrichGoal(goal, now = new Date()) {
  const target = num(goal.target_amount);
  const current = num(goal.current_amount);
  return {
    ...goal,
    target_amount: target,
    current_amount: current,
    progress_percent: Math.min(100, percent(current, target)),
    remaining_amount: round2(Math.max(0, target - current)),
    required_monthly_saving: requiredMonthlySaving({
      targetAmount: target, currentAmount: current, targetDate: goal.target_date, now,
    }),
    status: goalStatus({
      targetAmount: target, currentAmount: current,
      targetDate: goal.target_date, createdAt: goal.created_at, now,
    }),
  };
}

/** Budget state: ok (<80%), warning (>=80% and <=100%), overspent (>100%). */
function budgetState(spent, limit) {
  const s = num(spent);
  const l = num(limit);
  if (l <= 0) return s > 0 ? 'overspent' : 'ok';
  if (s > l) return 'overspent';
  if (s >= l * 0.8) return 'warning';
  return 'ok';
}

function budgetStatus(spent, limit) {
  const s = round2(num(spent));
  const l = round2(num(limit));
  return {
    spent: s,
    limit: l,
    remaining: round2(l - s),
    percent: percent(s, l),
    state: budgetState(s, l),
  };
}

function savingsRate(income, expense) {
  const inc = num(income);
  if (inc <= 0) return 0;
  return round2(((inc - num(expense)) / inc) * 100);
}

/** Validate/normalise a YYYY-MM month string. Returns null if invalid. */
function parseMonth(value) {
  if (typeof value !== 'string') return null;
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(value.trim());
  if (!m) return null;
  return { year: Number(m[1]), month: Number(m[2]), key: `${m[1]}-${m[2]}` };
}

function currentMonthKey(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

/** [start, end) ISO dates (YYYY-MM-DD) covering the given YYYY-MM month. */
function monthRange(monthKey) {
  const parsed = parseMonth(monthKey);
  if (!parsed) return null;
  const start = new Date(Date.UTC(parsed.year, parsed.month - 1, 1));
  const end = new Date(Date.UTC(parsed.year, parsed.month, 1));
  const fmt = (d) => d.toISOString().slice(0, 10);
  return { start: fmt(start), end: fmt(end) };
}

/** Last `count` month keys ending at endKey (inclusive), oldest first. */
function lastNMonths(endKey, count = 6) {
  const parsed = parseMonth(endKey);
  if (!parsed) return [];
  const keys = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(parsed.year, parsed.month - 1 - i, 1));
    keys.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
  }
  return keys;
}

/**
 * Merge raw monthly rows [{month, income, expense}] onto a fixed month list,
 * filling missing months with zeros. Pure aggregation helper for dashboard.
 */
function buildMonthlyTrend(monthKeys, rows) {
  const byMonth = new Map((rows || []).map((r) => [r.month, r]));
  return monthKeys.map((month) => {
    const row = byMonth.get(month) || {};
    return { month, income: round2(num(row.income)), expense: round2(num(row.expense)) };
  });
}

/** Add percent share to category breakdown rows [{category, amount, color}]. */
function buildCategoryBreakdown(rows) {
  const total = (rows || []).reduce((sum, r) => sum + num(r.amount), 0);
  return (rows || []).map((r) => ({
    category: r.category,
    category_id: r.category_id != null ? r.category_id : null,
    amount: round2(num(r.amount)),
    percent: percent(r.amount, total),
    color: r.color || null,
  }));
}

/** Normalise a MySQL DATE (Date object or string) to YYYY-MM-DD. */
function dateOnly(value) {
  if (!value) return null;
  if (value instanceof Date) {
    const pad = (n) => String(n).padStart(2, '0');
    return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
  }
  return String(value).slice(0, 10);
}

module.exports = {
  dateOnly,
  round2, num, percent, monthsBetween, requiredMonthlySaving, goalStatus,
  enrichGoal, budgetState, budgetStatus, savingsRate, parseMonth,
  currentMonthKey, monthRange, lastNMonths, buildMonthlyTrend, buildCategoryBreakdown,
};
