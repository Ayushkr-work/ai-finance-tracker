'use strict';

const { pool } = require('../config/db');
const { ApiError } = require('../utils/errors');
const { num, round2 } = require('../utils/finance');

const SELECT = `
  SELECT w.*,
    w.opening_balance
      + COALESCE(SUM(CASE WHEN t.type = 'income' THEN t.amount END), 0)
      - COALESCE(SUM(CASE WHEN t.type = 'expense' THEN t.amount END), 0) AS balance,
    COUNT(t.id) AS transaction_count
  FROM wallets w LEFT JOIN transactions t ON t.wallet_id = w.id`;

function present(row) {
  return {
    ...row,
    opening_balance: num(row.opening_balance),
    balance: round2(num(row.balance)),
    transaction_count: Number(row.transaction_count) || 0,
    is_default: Boolean(row.is_default),
  };
}

async function list(req, res) {
  const [rows] = await pool.query(
    `${SELECT} WHERE w.user_id = ? GROUP BY w.id ORDER BY w.is_default DESC, w.created_at ASC`,
    [req.user.id],
  );
  const wallets = rows.map(present);
  res.json({
    wallets,
    total_balance: round2(wallets.reduce((s, w) => s + w.balance, 0)),
  });
}

async function create(req, res) {
  const { name, type, opening_balance: opening, is_default: makeDefault } = req.body;
  const [[{ count }]] = await pool.query(
    'SELECT COUNT(*) AS count FROM wallets WHERE user_id = ?', [req.user.id],
  );
  const isDefault = makeDefault || Number(count) === 0;
  if (isDefault) {
    await pool.query('UPDATE wallets SET is_default = 0 WHERE user_id = ?', [req.user.id]);
  }
  const [result] = await pool.query(
    'INSERT INTO wallets (user_id, name, type, opening_balance, is_default) VALUES (?, ?, ?, ?, ?)',
    [req.user.id, name, type || 'bank', opening ?? 0, isDefault ? 1 : 0],
  );
  const [rows] = await pool.query(`${SELECT} WHERE w.id = ? GROUP BY w.id`, [result.insertId]);
  res.status(201).json({ wallet: present(rows[0]) });
}

async function update(req, res) {
  const [existing] = await pool.query(
    'SELECT * FROM wallets WHERE id = ? AND user_id = ?', [req.params.id, req.user.id],
  );
  if (!existing.length) throw new ApiError(404, 'Wallet not found');
  const cur = existing[0];
  const next = {
    name: req.body.name ?? cur.name,
    type: req.body.type ?? cur.type,
    opening_balance: req.body.opening_balance ?? cur.opening_balance,
    is_default: req.body.is_default !== undefined ? req.body.is_default : Boolean(cur.is_default),
  };
  if (next.is_default) {
    await pool.query('UPDATE wallets SET is_default = 0 WHERE user_id = ?', [req.user.id]);
  }
  await pool.query(
    'UPDATE wallets SET name = ?, type = ?, opening_balance = ?, is_default = ? WHERE id = ? AND user_id = ?',
    [next.name, next.type, next.opening_balance, next.is_default ? 1 : 0, req.params.id, req.user.id],
  );
  const [rows] = await pool.query(`${SELECT} WHERE w.id = ? GROUP BY w.id`, [req.params.id]);
  res.json({ wallet: present(rows[0]) });
}

async function remove(req, res) {
  const [existing] = await pool.query(
    'SELECT * FROM wallets WHERE id = ? AND user_id = ?', [req.params.id, req.user.id],
  );
  if (!existing.length) throw new ApiError(404, 'Wallet not found');
  // Transactions keep existing with wallet_id = NULL (FK ON DELETE SET NULL).
  await pool.query('DELETE FROM wallets WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]);
  if (existing[0].is_default) {
    const [rest] = await pool.query(
      'SELECT id FROM wallets WHERE user_id = ? ORDER BY created_at ASC LIMIT 1', [req.user.id],
    );
    if (rest.length) {
      await pool.query('UPDATE wallets SET is_default = 1 WHERE id = ?', [rest[0].id]);
    }
  }
  res.json({ message: 'Wallet deleted' });
}

/** Default wallet id for a user, or null. Used when a transaction omits wallet_id. */
async function defaultWalletId(userId) {
  const [rows] = await pool.query(
    'SELECT id FROM wallets WHERE user_id = ? ORDER BY is_default DESC, created_at ASC LIMIT 1',
    [userId],
  );
  return rows.length ? rows[0].id : null;
}

module.exports = { list, create, update, remove, defaultWalletId };
