'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  parseCsv, parseImportDate, parseImportAmount, parseImportCsv, duplicateKey, TEMPLATE_CSV,
} = require('../utils/csvImport');
const { transactionsToCsv } = require('../utils/insights');
const { generateMonthlyPdf } = require('../utils/pdfReport');
const { rateLimit } = require('../middleware/rateLimit');

test('parseCsv handles quotes, commas and CRLF', () => {
  const rows = parseCsv('a,b\r\n"hello, world","say ""hi"""\r\n', ',');
  assert.deepEqual(rows, [['a', 'b'], ['hello, world', 'say "hi"']]);
});

test('parseImportDate handles Indian and ISO formats', () => {
  assert.equal(parseImportDate('2026-12-21'), '2026-12-21');
  assert.equal(parseImportDate('21/12/2026'), '2026-12-21');
  assert.equal(parseImportDate('21-12-2026'), '2026-12-21');
  assert.equal(parseImportDate('03/04/2026'), '2026-04-03'); // day-first
  assert.equal(parseImportDate('21-Dec-2026'), '2026-12-21');
  assert.equal(parseImportDate('21 Dec 2026'), '2026-12-21');
  assert.equal(parseImportDate('Dec 21, 2026'), '2026-12-21');
  assert.equal(parseImportDate('31/02/2026'), null); // invalid day
  assert.equal(parseImportDate('not a date'), null);
  assert.equal(parseImportDate(''), null);
});

test('parseImportAmount handles rupee, commas, Dr/Cr and parentheses', () => {
  assert.deepEqual(parseImportAmount('₹1,64,300.50'), { amount: 164300.5, sign: 0 });
  assert.deepEqual(parseImportAmount('Rs. 450'), { amount: 450, sign: 0 });
  assert.deepEqual(parseImportAmount('500.00 Dr'), { amount: 500, sign: -1 });
  assert.deepEqual(parseImportAmount('30000 Cr'), { amount: 30000, sign: 1 });
  assert.deepEqual(parseImportAmount('(1,250)'), { amount: 1250, sign: -1 });
  assert.deepEqual(parseImportAmount('-200'), { amount: 200, sign: -1 });
  assert.equal(parseImportAmount(''), null);
  assert.equal(parseImportAmount('-'), null);
  assert.equal(parseImportAmount('abc'), null);
  assert.equal(parseImportAmount('0'), null);
});

test('parseImportCsv parses a bank statement with preamble and Debit/Credit', () => {
  const csv = [
    'HDFC Bank Statement',
    'Account No: XXXX1234',
    'Date,Narration,Debit,Credit,Balance',
    '01/12/2026,UPI-SWIGGY,450.00,,10000',
    '02/12/2026,SALARY CREDIT,,30000.00,40000',
    '03/12/2026,ATM WDL,2000,,38000',
  ].join('\n');
  const { rows, errors } = parseImportCsv(csv);
  assert.equal(errors.length, 0);
  assert.equal(rows.length, 3);
  assert.deepEqual(
    rows.map((r) => [r.transaction_date, r.type, r.amount]),
    [['2026-12-01', 'expense', 450], ['2026-12-02', 'income', 30000], ['2026-12-03', 'expense', 2000]],
  );
});

test('parseImportCsv round-trips this app\'s own export format', () => {
  const exported = transactionsToCsv([
    {
      transaction_date: '2026-12-01', type: 'expense', category_name: 'Food & Dining',
      note: 'Swiggy, dinner', amount: '450.00', payment_method: 'upi', wallet_name: 'UPI',
    },
    {
      transaction_date: '2026-12-02', type: 'income', category_name: 'Salary',
      note: 'December salary', amount: '30000.00', payment_method: 'bank_transfer', wallet_name: 'HDFC Bank',
    },
  ]);
  const { rows, errors } = parseImportCsv(`\ufeff${exported}`);
  assert.equal(errors.length, 0);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].note, 'Swiggy, dinner');
  assert.equal(rows[0].category_name, 'Food & Dining');
  assert.equal(rows[0].payment_method, 'upi');
  assert.equal(rows[1].type, 'income');
  assert.equal(rows[1].amount, 30000);
});

test('parseImportCsv reports row errors without dropping good rows', () => {
  const csv = [
    'Date,Note,Amount',
    '2026-12-01,Good row,100',
    '32/13/2026,Bad date,100',
    '2026-12-03,Bad amount,xyz',
    '2026-12-04,Also good,-250',
  ].join('\n');
  const { rows, errors } = parseImportCsv(csv);
  assert.equal(rows.length, 2);
  assert.equal(errors.length, 2);
  assert.equal(rows[1].type, 'expense');
});

test('parseImportCsv parses the CSV template', () => {
  const { rows, errors } = parseImportCsv(TEMPLATE_CSV);
  assert.equal(errors.length, 0);
  assert.equal(rows.length, 4);
});

test('parseImportCsv rejects files without recognisable columns', () => {
  const { rows, errors } = parseImportCsv('foo,bar\n1,2\n');
  assert.equal(rows.length, 0);
  assert.equal(errors.length, 1);
});

test('duplicateKey matches same date/type/amount/note regardless of case', () => {
  const a = duplicateKey({ transaction_date: '2026-12-01', type: 'expense', amount: 450, note: 'Swiggy Order' });
  const b = duplicateKey({ transaction_date: '2026-12-01', type: 'expense', amount: '450.00', note: 'swiggy  order' });
  assert.equal(a, b);
});

test('generateMonthlyPdf returns a valid PDF buffer', async () => {
  const pdf = await generateMonthlyPdf({
    month_label: 'December 2026',
    user_name: 'Ayush Kumar',
    income: 30000,
    spent: 12450,
    no_spend_days: 9,
    story: { headline: 'A steady month', paragraphs: ['You kept more than you spent.'] },
    top_categories: [
      { category: 'Food & Dining', amount: 4200, percent: 34 },
      { category: 'Transport', amount: 1800, percent: 14 },
    ],
    budgets: [{ category_name: 'Food & Dining', spent: 4200, limit: 5000, state: 'warning' }],
    goals: [{ title: 'Laptop', current_amount: 15000, target_amount: 60000, progress_percent: 25, status: 'on_track' }],
    transactions: [
      { transaction_date: '2026-12-01', category_name: 'Food & Dining', note: 'Swiggy', type: 'expense', amount: 450 },
      { transaction_date: '2026-12-02', category_name: 'Salary', note: 'Salary', type: 'income', amount: 30000 },
    ],
  });
  assert.ok(Buffer.isBuffer(pdf));
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
  assert.ok(pdf.length > 2000, `pdf too small: ${pdf.length}`);
});

test('generateMonthlyPdf handles an empty month', async () => {
  const pdf = await generateMonthlyPdf({
    month_label: 'January 2027', income: 0, spent: 0, no_spend_days: 0,
    story: { headline: '', paragraphs: [] }, top_categories: [], budgets: [], goals: [], transactions: [],
  });
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
});

test('rateLimit blocks after max requests in the window', () => {
  const prevEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  try {
    const limiter = rateLimit({ windowMs: 60000, max: 2 });
    const run = () => {
      let status = 200;
      const res = {
        setHeader() {},
        status(code) { status = code; return this; },
        json() { return this; },
      };
      let nextCalled = false;
      limiter({ ip: '1.2.3.4' }, res, () => { nextCalled = true; });
      return { status, nextCalled };
    };
    assert.equal(run().nextCalled, true);
    assert.equal(run().nextCalled, true);
    const blocked = run();
    assert.equal(blocked.nextCalled, false);
    assert.equal(blocked.status, 429);
  } finally {
    process.env.NODE_ENV = prevEnv;
  }
});
