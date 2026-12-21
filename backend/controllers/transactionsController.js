'use strict';

const { pool } = require('../config/db');
const { ApiError } = require('../utils/errors');
const { num, parseMonth, monthRange } = require('../utils/finance');
const { defaultWalletId } = require('./walletsController');

function present(row) {
  return { ...row, amount: num(row.amount) };
}

async function assertCategoryUsable(userId, categoryId) {
  if (categoryId == null) return;
  const [rows] = await pool.query(
    'SELECT id FROM categories WHERE id = ? AND (is_default = 1 OR user_id = ?)',
    [categoryId, userId],
  );
  if (!rows.length) throw new ApiError(400, 'Category not found or not accessible');
}

const SELECT = `
  SELECT t.*, c.name AS category_name, c.color AS category_color, c.icon AS category_icon,
         w.name AS wallet_name
  FROM transactions t
  LEFT JOIN categories c ON c.id = t.category_id
  LEFT JOIN wallets w ON w.id = t.wallet_id`;

async function list(req, res) {
  const { search, category_id: categoryId, type, month, payment_method: paymentMethod, wallet_id: walletId } = req.query;
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 50));

  const where = ['t.user_id = ?'];
  const params = [req.user.id];
  if (search) { where.push('t.note LIKE ?'); params.push(`%${search}%`); }
  if (categoryId) { where.push('t.category_id = ?'); params.push(Number(categoryId)); }
  if (type) { where.push('t.type = ?'); params.push(type); }
  if (paymentMethod) {
    // Stored values vary in case/format across phases ('UPI', 'upi', 'Bank Transfer').
    where.push("LOWER(REPLACE(t.payment_method, ' ', '_')) = ?");
    params.push(String(paymentMethod).toLowerCase().replace(/ /g, '_'));
  }
  if (walletId) { where.push('t.wallet_id = ?'); params.push(Number(walletId)); }
  if (month) {
    if (!parseMonth(month)) throw new ApiError(400, 'month must be YYYY-MM');
    const range = monthRange(month);
    where.push('t.transaction_date >= ? AND t.transaction_date < ?');
    params.push(range.start, range.end);
  }
  const whereSql = where.join(' AND ');

  const [[{ total }]] = await pool.query(
    `SELECT COUNT(*) AS total FROM transactions t WHERE ${whereSql}`, params,
  );
  const [rows] = await pool.query(
    `${SELECT} WHERE ${whereSql}
     ORDER BY t.transaction_date DESC, t.id DESC LIMIT ? OFFSET ?`,
    [...params, limit, (page - 1) * limit],
  );
  res.json({ transactions: rows.map(present), total: Number(total), page, limit });
}

async function create(req, res) {
  const { category_id: categoryId, type, amount, note, transaction_date: date, payment_method: method } = req.body;
  await assertCategoryUsable(req.user.id, categoryId);
  const walletId = req.body.wallet_id ?? (await defaultWalletId(req.user.id));
  const [result] = await pool.query(
    `INSERT INTO transactions (user_id, category_id, wallet_id, type, amount, note, transaction_date, payment_method)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [req.user.id, categoryId ?? null, walletId, type, amount, note ?? null, date, method ?? null],
  );
  const [rows] = await pool.query(`${SELECT} WHERE t.id = ? AND t.user_id = ?`, [result.insertId, req.user.id]);
  res.status(201).json({ transaction: present(rows[0]) });
}

async function update(req, res) {
  const [existing] = await pool.query(
    'SELECT * FROM transactions WHERE id = ? AND user_id = ?', [req.params.id, req.user.id],
  );
  if (!existing.length) throw new ApiError(404, 'Transaction not found');
  const cur = existing[0];
  const next = {
    category_id: req.body.category_id !== undefined ? req.body.category_id : cur.category_id,
    type: req.body.type ?? cur.type,
    amount: req.body.amount ?? cur.amount,
    note: req.body.note !== undefined ? req.body.note : cur.note,
    transaction_date: req.body.transaction_date ?? cur.transaction_date,
    payment_method: req.body.payment_method !== undefined ? req.body.payment_method : cur.payment_method,
    wallet_id: req.body.wallet_id !== undefined ? req.body.wallet_id : cur.wallet_id,
  };
  await assertCategoryUsable(req.user.id, next.category_id);
  await pool.query(
    `UPDATE transactions SET category_id = ?, type = ?, amount = ?, note = ?,
       transaction_date = ?, payment_method = ?, wallet_id = ? WHERE id = ? AND user_id = ?`,
    [next.category_id, next.type, next.amount, next.note, next.transaction_date,
      next.payment_method, next.wallet_id, req.params.id, req.user.id],
  );
  const [rows] = await pool.query(`${SELECT} WHERE t.id = ? AND t.user_id = ?`, [req.params.id, req.user.id]);
  res.json({ transaction: present(rows[0]) });
}

async function remove(req, res) {
  const [result] = await pool.query(
    'DELETE FROM transactions WHERE id = ? AND user_id = ?', [req.params.id, req.user.id],
  );
  if (!result.affectedRows) throw new ApiError(404, 'Transaction not found');
  res.json({ message: 'Transaction deleted' });
}

module.exports = { list, create, update, remove };
