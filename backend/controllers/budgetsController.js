'use strict';

const { pool } = require('../config/db');
const { ApiError } = require('../utils/errors');
const {
  num, budgetStatus, parseMonth, currentMonthKey, monthRange,
} = require('../utils/finance');

const SELECT = `
  SELECT b.*, c.name AS category_name, c.color AS category_color, c.icon AS category_icon
  FROM budgets b JOIN categories c ON c.id = b.category_id`;

function present(row) {
  return { ...row, monthly_limit: num(row.monthly_limit) };
}

async function assertCategoryUsable(userId, categoryId) {
  const [rows] = await pool.query(
    'SELECT id FROM categories WHERE id = ? AND (is_default = 1 OR user_id = ?)',
    [categoryId, userId],
  );
  if (!rows.length) throw new ApiError(400, 'Category not found or not accessible');
}

async function list(req, res) {
  const [rows] = await pool.query(`${SELECT} WHERE b.user_id = ? ORDER BY c.name ASC`, [req.user.id]);
  res.json({ budgets: rows.map(present) });
}

async function create(req, res) {
  const { category_id: categoryId, monthly_limit: limit } = req.body;
  await assertCategoryUsable(req.user.id, categoryId);
  const [existing] = await pool.query(
    'SELECT id FROM budgets WHERE user_id = ? AND category_id = ?', [req.user.id, categoryId],
  );
  if (existing.length) throw new ApiError(409, 'A budget already exists for this category');
  const [result] = await pool.query(
    'INSERT INTO budgets (user_id, category_id, monthly_limit) VALUES (?, ?, ?)',
    [req.user.id, categoryId, limit],
  );
  const [rows] = await pool.query(`${SELECT} WHERE b.id = ? AND b.user_id = ?`, [result.insertId, req.user.id]);
  res.status(201).json({ budget: present(rows[0]) });
}

async function update(req, res) {
  const [existing] = await pool.query(
    'SELECT * FROM budgets WHERE id = ? AND user_id = ?', [req.params.id, req.user.id],
  );
  if (!existing.length) throw new ApiError(404, 'Budget not found');
  const limit = req.body.monthly_limit ?? existing[0].monthly_limit;
  await pool.query(
    'UPDATE budgets SET monthly_limit = ? WHERE id = ? AND user_id = ?',
    [limit, req.params.id, req.user.id],
  );
  const [rows] = await pool.query(`${SELECT} WHERE b.id = ? AND b.user_id = ?`, [req.params.id, req.user.id]);
  res.json({ budget: present(rows[0]) });
}

async function remove(req, res) {
  const [result] = await pool.query(
    'DELETE FROM budgets WHERE id = ? AND user_id = ?', [req.params.id, req.user.id],
  );
  if (!result.affectedRows) throw new ApiError(404, 'Budget not found');
  res.json({ message: 'Budget deleted' });
}

async function status(req, res) {
  const month = req.query.month || currentMonthKey();
  if (!parseMonth(month)) throw new ApiError(400, 'month must be YYYY-MM');
  const range = monthRange(month);
  const [rows] = await pool.query(
    `SELECT b.id, b.category_id, b.monthly_limit,
            c.name AS category_name, c.color AS category_color, c.icon AS category_icon,
            COALESCE(SUM(t.amount), 0) AS spent
     FROM budgets b
     JOIN categories c ON c.id = b.category_id
     LEFT JOIN transactions t
       ON t.category_id = b.category_id AND t.user_id = b.user_id
      AND t.type = 'expense'
      AND t.transaction_date >= ? AND t.transaction_date < ?
     WHERE b.user_id = ?
     GROUP BY b.id, b.category_id, b.monthly_limit, c.name, c.color, c.icon
     ORDER BY c.name ASC`,
    [range.start, range.end, req.user.id],
  );
  const budgets = rows.map((row) => ({
    id: row.id,
    category_id: row.category_id,
    category_name: row.category_name,
    category_color: row.category_color,
    category_icon: row.category_icon,
    ...budgetStatus(row.spent, row.monthly_limit),
  }));
  res.json({ month, budgets });
}

module.exports = { list, create, update, remove, status };
