'use strict';

const { pool } = require('../config/db');
const { ApiError } = require('../utils/errors');
const { num, dateOnly } = require('../utils/finance');
const { advanceDate, dueOccurrences, todayStr } = require('../utils/recurring');

const SELECT = `
  SELECT r.*, c.name AS category_name, c.color AS category_color, w.name AS wallet_name
  FROM recurring_expenses r
  LEFT JOIN categories c ON c.id = r.category_id
  LEFT JOIN wallets w ON w.id = r.wallet_id`;

function present(row) {
  return {
    ...row,
    amount: num(row.amount),
    next_due_date: dateOnly(row.next_due_date),
    last_generated_date: row.last_generated_date ? dateOnly(row.last_generated_date) : null,
    auto_add: Boolean(row.auto_add),
    is_active: Boolean(row.is_active),
  };
}

/**
 * Materialise due auto-add recurring expenses into transactions.
 * Idempotent: next_due_date advances past today and last_generated_date is
 * recorded, so re-running never duplicates. Called on dashboard load.
 */
async function materializeDue(userId, now = new Date()) {
  const today = todayStr(now);
  const [rows] = await pool.query(
    `SELECT * FROM recurring_expenses
     WHERE user_id = ? AND is_active = 1 AND auto_add = 1 AND next_due_date <= ?`,
    [userId, today],
  );
  let created = 0;
  for (const r of rows) {
    const { occurrences, nextDue } = dueOccurrences(
      dateOnly(r.next_due_date), r.frequency, today,
    );
    for (const date of occurrences) {
      // eslint-disable-next-line no-await-in-loop
      await pool.query(
        `INSERT INTO transactions
           (user_id, category_id, wallet_id, recurring_id, type, amount, note, transaction_date, payment_method)
         VALUES (?, ?, ?, ?, 'expense', ?, ?, ?, ?)`,
        [userId, r.category_id, r.wallet_id, r.id, r.amount, r.name, date, r.payment_method],
      );
      created += 1;
    }
    if (occurrences.length) {
      // eslint-disable-next-line no-await-in-loop
      await pool.query(
        'UPDATE recurring_expenses SET next_due_date = ?, last_generated_date = ? WHERE id = ?',
        [nextDue, occurrences[occurrences.length - 1], r.id],
      );
    }
  }
  return created;
}

async function list(req, res) {
  await materializeDue(req.user.id);
  const [rows] = await pool.query(
    `${SELECT} WHERE r.user_id = ? ORDER BY r.is_active DESC, r.next_due_date ASC`,
    [req.user.id],
  );
  res.json({ recurring: rows.map(present) });
}

async function create(req, res) {
  const b = req.body;
  const [result] = await pool.query(
    `INSERT INTO recurring_expenses
       (user_id, name, amount, category_id, wallet_id, payment_method, frequency, next_due_date, auto_add)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [req.user.id, b.name, b.amount, b.category_id ?? null, b.wallet_id ?? null,
      b.payment_method ?? null, b.frequency || 'monthly', b.next_due_date,
      b.auto_add === false ? 0 : 1],
  );
  await materializeDue(req.user.id);
  const [rows] = await pool.query(`${SELECT} WHERE r.id = ?`, [result.insertId]);
  res.status(201).json({ recurring: present(rows[0]) });
}

async function update(req, res) {
  const [existing] = await pool.query(
    'SELECT * FROM recurring_expenses WHERE id = ? AND user_id = ?', [req.params.id, req.user.id],
  );
  if (!existing.length) throw new ApiError(404, 'Recurring expense not found');
  const cur = existing[0];
  const pick = (key, curKey) => (req.body[key] !== undefined ? req.body[key] : cur[curKey || key]);
  const next = {
    name: pick('name'),
    amount: pick('amount'),
    category_id: pick('category_id'),
    wallet_id: pick('wallet_id'),
    payment_method: pick('payment_method'),
    frequency: pick('frequency'),
    next_due_date: req.body.next_due_date || dateOnly(cur.next_due_date),
    auto_add: req.body.auto_add !== undefined ? (req.body.auto_add ? 1 : 0) : cur.auto_add,
    is_active: req.body.is_active !== undefined ? (req.body.is_active ? 1 : 0) : cur.is_active,
  };
  await pool.query(
    `UPDATE recurring_expenses SET name = ?, amount = ?, category_id = ?, wallet_id = ?,
       payment_method = ?, frequency = ?, next_due_date = ?, auto_add = ?, is_active = ?
     WHERE id = ? AND user_id = ?`,
    [next.name, next.amount, next.category_id, next.wallet_id, next.payment_method,
      next.frequency, next.next_due_date, next.auto_add, next.is_active,
      req.params.id, req.user.id],
  );
  await materializeDue(req.user.id);
  const [rows] = await pool.query(`${SELECT} WHERE r.id = ?`, [req.params.id]);
  res.json({ recurring: present(rows[0]) });
}

/** Manually add this occurrence now (for auto_add = off) and advance the date. */
async function runNow(req, res) {
  const [rows] = await pool.query(
    'SELECT * FROM recurring_expenses WHERE id = ? AND user_id = ?', [req.params.id, req.user.id],
  );
  if (!rows.length) throw new ApiError(404, 'Recurring expense not found');
  const r = rows[0];
  const dueDate = dateOnly(r.next_due_date);
  const today = todayStr();
  const txDate = dueDate <= today ? dueDate : today;
  await pool.query(
    `INSERT INTO transactions
       (user_id, category_id, wallet_id, recurring_id, type, amount, note, transaction_date, payment_method)
     VALUES (?, ?, ?, ?, 'expense', ?, ?, ?, ?)`,
    [req.user.id, r.category_id, r.wallet_id, r.id, r.amount, r.name, txDate, r.payment_method],
  );
  await pool.query(
    'UPDATE recurring_expenses SET next_due_date = ?, last_generated_date = ? WHERE id = ?',
    [advanceDate(dueDate, r.frequency), txDate, r.id],
  );
  const [updated] = await pool.query(`${SELECT} WHERE r.id = ?`, [r.id]);
  res.json({ recurring: present(updated[0]), message: 'Expense added' });
}

async function remove(req, res) {
  const [result] = await pool.query(
    'DELETE FROM recurring_expenses WHERE id = ? AND user_id = ?', [req.params.id, req.user.id],
  );
  if (!result.affectedRows) throw new ApiError(404, 'Recurring expense not found');
  res.json({ message: 'Recurring expense deleted' });
}

module.exports = { list, create, update, runNow, remove, materializeDue };
