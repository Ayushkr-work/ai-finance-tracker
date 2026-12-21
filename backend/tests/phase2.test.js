'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseQuickAdd } = require('../utils/quickAdd');
const { fallbackAnswer } = require('../utils/assistant');
const { advanceDate, dueOccurrences } = require('../utils/recurring');
const { equalShares, splitTotals, balancesByPerson } = require('../utils/splits');
const { currentStreak, heatmapDays } = require('../utils/streaks');

const NOW = new Date('2026-12-21T10:00:00');

test('quick-add parses "250 swiggy"', () => {
  const r = parseQuickAdd('250 swiggy', NOW);
  assert.equal(r.amount, 250);
  assert.equal(r.type, 'expense');
  assert.equal(r.category_name, 'Food & Dining');
  assert.equal(r.note, 'Swiggy');
  assert.equal(r.transaction_date, '2026-12-21');
});

test('quick-add parses "paid 500 for groceries yesterday" with cash', () => {
  const r = parseQuickAdd('paid 500 for groceries yesterday cash', NOW);
  assert.equal(r.amount, 500);
  assert.equal(r.category_name, 'Groceries');
  assert.equal(r.payment_method, 'cash');
  assert.equal(r.transaction_date, '2026-12-20');
});

test('quick-add detects income and k suffix / commas / rupee sign', () => {
  assert.equal(parseQuickAdd('salary 30000', NOW).type, 'income');
  assert.equal(parseQuickAdd('salary 30k', NOW).amount, 30000);
  assert.equal(parseQuickAdd('₹1,200 uber', NOW).amount, 1200);
  assert.equal(parseQuickAdd('₹1,200 uber', NOW).category_name, 'Transport');
});

test('quick-add rejects questions and amount-less text', () => {
  assert.equal(parseQuickAdd('can I afford a 5000 phone?', NOW), null);
  assert.equal(parseQuickAdd('where did I spend most?', NOW), null);
  assert.equal(parseQuickAdd('hello', NOW), null);
  assert.equal(parseQuickAdd('', NOW), null);
});

const SUMMARY = {
  month_label: 'December 2026',
  spent_this_month: 42000, spent_this_year: 380000, income_this_month: 78000,
  savings: 36000, savings_rate_percent: 46, total_budget: 34000, budget_left: 8000,
  category_breakdown: [
    { category: 'Rent', amount: 18000, percent: 43 },
    { category: 'Groceries', amount: 6800, percent: 16 },
  ],
  budgets: [{ category_name: 'Food & Dining', spent: 5200, limit: 6000, percent: 87, state: 'warning' }],
  goals: [{ title: 'New Laptop', current_amount: 54000, target_amount: 90000, progress_percent: 60, status: 'on_track', required_monthly_saving: 9000 }],
  wallets: [{ name: 'HDFC Bank', balance: 50000 }],
  upcoming_recurring: [{ name: 'House rent', amount: 18000, next_due_date: '2026-12-30' }],
  no_spend_streak: 3,
};

test('fallback answers affordability from real savings', () => {
  assert.match(fallbackAnswer('can I afford a 5000 phone?', SUMMARY), /Yes/);
  assert.match(fallbackAnswer('can I afford ₹90000 laptop?', SUMMARY), /Not comfortably/);
});

test('fallback answers budgets, goals, top category, streak', () => {
  assert.match(fallbackAnswer('how are my budgets?', SUMMARY), /Food & Dining/);
  assert.match(fallbackAnswer('how are my goals?', SUMMARY), /New Laptop/);
  assert.match(fallbackAnswer('where did I spend most this month?', SUMMARY), /Rent/);
  assert.match(fallbackAnswer('what is my no-spend streak?', SUMMARY), /3 days/);
  assert.match(fallbackAnswer('wallet balance?', SUMMARY), /HDFC Bank/);
});

test('recurring advanceDate weekly and monthly month-end clamp', () => {
  assert.equal(advanceDate('2026-12-21', 'weekly'), '2026-12-28');
  assert.equal(advanceDate('2026-01-31', 'monthly'), '2026-02-28');
  assert.equal(advanceDate('2026-12-15', 'monthly'), '2027-01-15');
});

test('dueOccurrences collects missed occurrences and advances past today', () => {
  const { occurrences, nextDue } = dueOccurrences('2026-10-01', 'monthly', '2026-12-21');
  assert.deepEqual(occurrences, ['2026-10-01', '2026-11-01', '2026-12-01']);
  assert.equal(nextDue, '2027-01-01');
  const none = dueOccurrences('2026-12-30', 'monthly', '2026-12-21');
  assert.deepEqual(none.occurrences, []);
  assert.equal(none.nextDue, '2026-12-30');
});

test('equalShares splits including payer, totals and balances', () => {
  const shares = equalShares(2400, ['Rahul', 'Priya']);
  assert.deepEqual(shares, [
    { name: 'Rahul', share_amount: 800 },
    { name: 'Priya', share_amount: 800 },
  ]);
  const parts = [
    { name: 'Rahul', share_amount: 800, settled: false },
    { name: 'Priya', share_amount: 800, settled: true },
  ];
  assert.deepEqual(splitTotals(parts), { owed_to_you: 800, settled_amount: 800 });
  assert.deepEqual(
    balancesByPerson([{ participants: parts }, { participants: [{ name: 'Rahul', share_amount: 200, settled: false }] }]),
    [{ name: 'Rahul', owed: 1000 }],
  );
});

test('currentStreak and heatmapDays', () => {
  const spend = { '2026-12-18': 500 };
  assert.equal(currentStreak(spend, NOW), 3); // 19, 20, 21 no spend
  assert.equal(currentStreak({ '2026-12-21': 100 }, NOW), 0);
  const heat = heatmapDays(spend, 7, NOW);
  assert.equal(heat.length, 7);
  assert.equal(heat[6].date, '2026-12-21');
  assert.equal(heat.find((d) => d.date === '2026-12-18').amount, 500);
});
