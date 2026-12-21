'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  suggestCategoryFromHistory, keywordSuggestion, affordability,
  detectAnomalies, moneyStoryNarrative, challengesAndBadges,
  validateReceiptImage, parseReceiptExtraction, transactionsToCsv,
} = require('../utils/insights');

test('learned categorisation beats keywords and reports confidence', () => {
  const history = [
    { note: 'Swiggy', category_id: 4, category_name: 'Food & Dining', count: 9 },
    { note: 'Amazon', category_id: 7, category_name: 'Shopping', count: 3 },
    { note: 'Cafe Coffee Day', category_id: 4, category_name: 'Food & Dining', count: 2 },
  ];
  const exact = suggestCategoryFromHistory('swiggy', history);
  assert.equal(exact.category_id, 4);
  assert.equal(exact.source, 'history');
  assert.ok(exact.confidence > 0.9);
  const partial = suggestCategoryFromHistory('Swiggy dinner order', history);
  assert.equal(partial.category_name, 'Food & Dining');
  assert.equal(suggestCategoryFromHistory('random unknown thing', history), null);
  assert.equal(suggestCategoryFromHistory('', history), null);
});

test('keyword suggestion respects transaction type', () => {
  assert.equal(keywordSuggestion('Uber ride', 'expense').category_name, 'Transport');
  assert.equal(keywordSuggestion('Monthly salary', 'income').category_name, 'Salary');
  assert.equal(keywordSuggestion('Monthly salary', 'expense'), null);
  assert.equal(keywordSuggestion('xyzzy', 'expense'), null);
});

const AFFORD_BASE = {
  savings: 20000, budgetLeft: 8000, walletTotal: 60000,
  income: 78000, spent: 58000,
  goals: [{ title: 'New Laptop', required_monthly_saving: 9000, status: 'on_track' }],
};

test('affordability verdicts: comfortable / tight / not advisable', () => {
  assert.equal(affordability({ amount: 5000, itemName: 'phone', ...AFFORD_BASE }).verdict, 'comfortable');
  assert.equal(affordability({ amount: 24000, ...AFFORD_BASE }).verdict, 'tight');
  const no = affordability({ amount: 90000, ...AFFORD_BASE });
  assert.equal(no.verdict, 'not_advisable');
  assert.ok(no.months_to_save >= 3);
  // Wallet balance caps the verdict even with paper savings.
  assert.equal(affordability({ amount: 10000, ...AFFORD_BASE, walletTotal: 4000 }).verdict, 'not_advisable');
});

test('affordability reports goal delay impact', () => {
  const r = affordability({ amount: 18000, ...AFFORD_BASE });
  assert.equal(r.goal_impact[0].title, 'New Laptop');
  assert.equal(r.goal_impact[0].delay_months, 2);
  assert.match(r.detail, /₹20,000/);
});

function tx(id, amount, note, catId, catName, date) {
  return { id, amount, note, category_id: catId, category_name: catName, transaction_date: date };
}

test('anomaly: unusually large transaction in a category', () => {
  const now = new Date('2026-12-21T10:00:00');
  const txs = [
    tx(1, 3000, 'Clothes', 7, 'Shopping', '2026-10-16'),
    tx(2, 3500, 'Shoes', 7, 'Shopping', '2026-11-16'),
    tx(3, 3200, 'Electronics accessories', 7, 'Shopping', '2026-11-20'),
    tx(4, 3400, 'Clothes', 7, 'Shopping', '2026-12-10'),
    tx(5, 12999, 'New headphones (sale)', 7, 'Shopping', '2026-12-19'),
  ];
  const alerts = detectAnomalies(txs, [], [], { now, currentMonth: '2026-12' });
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].type, 'large_transaction');
  assert.equal(alerts[0].key, 'large-tx-5');
});

test('anomaly: category spike, duplicate and budget pace', () => {
  const now = new Date('2026-12-10T10:00:00');
  const txs = [
    tx(1, 450, 'Swiggy', 4, 'Food & Dining', '2026-12-08'),
    tx(2, 450, 'Swiggy', 4, 'Food & Dining', '2026-12-09'),
  ];
  const catMonthly = [
    { category_id: 4, category_name: 'Food & Dining', month: '2026-10', amount: 3000 },
    { category_id: 4, category_name: 'Food & Dining', month: '2026-11', amount: 3200 },
    { category_id: 4, category_name: 'Food & Dining', month: '2026-12', amount: 7000 },
  ];
  const budgets = [{ category_id: 4, category_name: 'Food & Dining', spent: 5400, limit: 6000 }];
  const alerts = detectAnomalies(txs, catMonthly, budgets, { now, currentMonth: '2026-12' });
  const types = alerts.map((a) => a.type).sort();
  assert.deepEqual(types, ['budget_pace', 'category_spike', 'possible_duplicate']);
});

test('anomaly: calm data produces no alerts', () => {
  const now = new Date('2026-12-21T10:00:00');
  const txs = [tx(1, 500, 'Groceries', 5, 'Groceries', '2026-12-20')];
  assert.deepEqual(detectAnomalies(txs, [], [], { now, currentMonth: '2026-12' }), []);
});

test('money story narrative uses real aggregates', () => {
  const story = moneyStoryNarrative({
    month_label: 'December 2026', income: 78000, spent: 42000, prev_spent: 48000,
    top_categories: [{ category: 'Rent', amount: 18000, percent: 43 }],
    biggest_change: { category: 'Shopping', delta: 6000 },
    budgets: [{ category_name: 'Food & Dining', state: 'ok' }],
    no_spend_days: 9, no_spend_streak: 2,
    goals: [{ title: 'New Laptop', progress_percent: 60, current_amount: 54000, target_amount: 90000, status: 'on_track' }],
  });
  assert.match(story.headline, /₹36,000/);
  assert.match(story.paragraphs.join(' '), /down ₹6,000/);
  assert.match(story.paragraphs.join(' '), /Shopping rose by ₹6,000/);
  const empty = moneyStoryNarrative({ month_label: 'January 2027', income: 0, spent: 0 });
  assert.match(empty.headline, /blank page/);
});

test('challenges and badges reflect progress', () => {
  const { challenges, badges } = challengesAndBadges({
    savings: 24000, income: 78000, noSpendStreak: 4, noSpendDaysThisMonth: 9,
    budgets: [{ state: 'ok' }, { state: 'ok' }, { state: 'ok' }],
    goals: [{ progress_percent: 60, status: 'on_track' }],
    transactionCount: 80, walletCount: 3, hasRecurring: true, hasSplit: true,
  });
  assert.equal(challenges.find((c) => c.id === 'save-20').done, true);
  assert.equal(challenges.find((c) => c.id === 'no-spend-3').done, true);
  assert.equal(badges.find((b) => b.id === 'saver').earned, true);
  assert.equal(badges.find((b) => b.id === 'organised').earned, true);
  assert.equal(badges.find((b) => b.id === 'streak-7').earned, false);
});

test('receipt image validation: type, size and magic bytes', () => {
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString('base64');
  assert.equal(validateReceiptImage(jpeg, 'image/jpeg').ok, true);
  assert.equal(validateReceiptImage(jpeg, 'image/png').ok, false); // magic mismatch
  assert.equal(validateReceiptImage(jpeg, 'application/pdf').ok, false);
  assert.equal(validateReceiptImage('!!!', 'image/jpeg').ok, false);
  const big = Buffer.alloc(5 * 1024 * 1024 + 10, 1);
  big[0] = 0xff; big[1] = 0xd8;
  assert.match(validateReceiptImage(big.toString('base64'), 'image/jpeg').error, /5 MB/);
});

test('receipt extraction JSON parsing tolerates fences and junk', () => {
  const parsed = parseReceiptExtraction('```json\n{"amount": 1249.5, "date": "2026-12-20", "merchant": "DMart", "category": "Groceries", "confidence": "high"}\n```');
  assert.equal(parsed.amount, 1249.5);
  assert.equal(parsed.merchant, 'DMart');
  assert.equal(parsed.date, '2026-12-20');
  assert.equal(parseReceiptExtraction('no json here'), null);
  assert.equal(parseReceiptExtraction('{"amount": "abc", "date": "20/12/2026"}').date, null);
});

test('CSV export escapes commas and quotes', () => {
  const csv = transactionsToCsv([{
    transaction_date: '2026-12-20', type: 'expense', category_name: 'Food & Dining',
    note: 'Dinner, "fancy" place', amount: '1500.00', payment_method: 'upi', wallet_name: 'UPI Wallet',
  }]);
  assert.match(csv, /Date,Type,Category/);
  assert.match(csv, /"Dinner, ""fancy"" place"/);
  assert.match(csv, /1500\.00/);
});
