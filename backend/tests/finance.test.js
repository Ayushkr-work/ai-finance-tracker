'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  requiredMonthlySaving, goalStatus, enrichGoal, budgetState, budgetStatus,
  savingsRate, parseMonth, monthRange, lastNMonths, buildMonthlyTrend,
  buildCategoryBreakdown, monthsBetween,
} = require('../utils/finance');

const NOW = new Date('2026-12-21T10:00:00');

test('requiredMonthlySaving splits remaining amount over months left', () => {
  assert.equal(requiredMonthlySaving({
    targetAmount: 120000, currentAmount: 60000, targetDate: '2027-06-21', now: NOW,
  }), 10000);
});

test('requiredMonthlySaving is 0 when goal already reached', () => {
  assert.equal(requiredMonthlySaving({
    targetAmount: 50000, currentAmount: 50000, targetDate: '2027-06-21', now: NOW,
  }), 0);
  assert.equal(requiredMonthlySaving({
    targetAmount: 50000, currentAmount: 60000, targetDate: '2027-06-21', now: NOW,
  }), 0);
});

test('requiredMonthlySaving returns full remaining when overdue / due now', () => {
  assert.equal(requiredMonthlySaving({
    targetAmount: 50000, currentAmount: 20000, targetDate: '2026-12-01', now: NOW,
  }), 30000);
});

test('goalStatus: completed, behind (overdue), on_track (ahead of pace), behind (slow pace)', () => {
  assert.equal(goalStatus({
    targetAmount: 100, currentAmount: 100, targetDate: '2027-01-01', now: NOW,
  }), 'completed');
  assert.equal(goalStatus({
    targetAmount: 100, currentAmount: 40, targetDate: '2026-12-01', now: NOW,
  }), 'behind');
  // Half the time elapsed, 60% saved -> on track.
  assert.equal(goalStatus({
    targetAmount: 100, currentAmount: 60, targetDate: '2027-06-21',
    createdAt: '2026-06-21', now: NOW,
  }), 'on_track');
  // Half the time elapsed, only 10% saved -> behind.
  assert.equal(goalStatus({
    targetAmount: 100, currentAmount: 10, targetDate: '2027-06-21',
    createdAt: '2026-06-21', now: NOW,
  }), 'behind');
});

test('enrichGoal adds progress, remaining, required saving, status (DECIMAL strings coerced)', () => {
  const goal = enrichGoal({
    target_amount: '90000.00', current_amount: '45000.00',
    target_date: '2027-03-21', created_at: '2026-09-21',
  }, NOW);
  assert.equal(goal.progress_percent, 50);
  assert.equal(goal.remaining_amount, 45000);
  assert.equal(goal.required_monthly_saving, 15000);
  assert.equal(goal.status, 'on_track');
});

test('budgetState thresholds: ok <80%, warning >=80%, overspent >100%', () => {
  assert.equal(budgetState(0, 1000), 'ok');
  assert.equal(budgetState(799, 1000), 'ok');
  assert.equal(budgetState(800, 1000), 'warning');
  assert.equal(budgetState(1000, 1000), 'warning');
  assert.equal(budgetState(1000.01, 1000), 'overspent');
});

test('budgetStatus returns spent/limit/remaining/percent/state', () => {
  assert.deepEqual(budgetStatus('4500.00', '6000.00'), {
    spent: 4500, limit: 6000, remaining: 1500, percent: 75, state: 'ok',
  });
  assert.equal(budgetStatus(7000, 6000).remaining, -1000);
});

test('savingsRate handles zero income', () => {
  assert.equal(savingsRate(100000, 60000), 40);
  assert.equal(savingsRate(0, 5000), 0);
  assert.equal(savingsRate(50000, 60000), -20);
});

test('parseMonth / monthRange / lastNMonths', () => {
  assert.deepEqual(parseMonth('2026-12'), { year: 2026, month: 12, key: '2026-12' });
  assert.equal(parseMonth('2026-13'), null);
  assert.equal(parseMonth('12-2026'), null);
  assert.deepEqual(monthRange('2026-12'), { start: '2026-12-01', end: '2027-01-01' });
  assert.deepEqual(monthRange('2026-02'), { start: '2026-02-01', end: '2026-03-01' });
  assert.deepEqual(lastNMonths('2026-12', 6),
    ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
  assert.deepEqual(lastNMonths('2027-02', 3), ['2026-12', '2027-01', '2027-02']);
});

test('monthsBetween counts whole months', () => {
  assert.equal(monthsBetween('2026-12-21', '2027-06-21'), 6);
  assert.equal(monthsBetween('2026-12-21', '2027-06-20'), 5);
});

test('buildMonthlyTrend fills missing months with zeros', () => {
  const trend = buildMonthlyTrend(['2026-11', '2026-12'], [
    { month: '2026-12', income: '78000.00', expense: '42000.50' },
  ]);
  assert.deepEqual(trend, [
    { month: '2026-11', income: 0, expense: 0 },
    { month: '2026-12', income: 78000, expense: 42000.5 },
  ]);
});

test('buildCategoryBreakdown adds percent shares', () => {
  const rows = buildCategoryBreakdown([
    { category: 'Rent', category_id: 9, amount: '18000.00', color: '#8b5cf6' },
    { category: 'Food & Dining', category_id: 4, amount: '6000.00', color: '#f97316' },
  ]);
  assert.equal(rows[0].percent, 75);
  assert.equal(rows[1].percent, 25);
  assert.deepEqual(buildCategoryBreakdown([]), []);
});
