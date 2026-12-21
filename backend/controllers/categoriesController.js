'use strict';

const { pool } = require('../config/db');
const { ApiError } = require('../utils/errors');

function present(row) {
  return { ...row, is_default: Boolean(row.is_default) };
}

async function list(req, res) {
  const [rows] = await pool.query(
    `SELECT * FROM categories WHERE is_default = 1 OR user_id = ?
     ORDER BY is_default DESC, type ASC, name ASC`,
    [req.user.id],
  );
  res.json({ categories: rows.map(present) });
}

async function create(req, res) {
  const { name, type, color, icon } = req.body;
  const [result] = await pool.query(
    'INSERT INTO categories (user_id, name, type, color, icon, is_default) VALUES (?, ?, ?, ?, ?, 0)',
    [req.user.id, name, type, color ?? null, icon ?? null],
  );
  const [rows] = await pool.query('SELECT * FROM categories WHERE id = ?', [result.insertId]);
  res.status(201).json({ category: present(rows[0]) });
}

async function getOwn(req) {
  const [rows] = await pool.query('SELECT * FROM categories WHERE id = ?', [req.params.id]);
  if (!rows.length) throw new ApiError(404, 'Category not found');
  if (rows[0].is_default || rows[0].user_id !== req.user.id) {
    throw new ApiError(403, 'You can only modify your own categories');
  }
  return rows[0];
}

async function update(req, res) {
  const cur = await getOwn(req);
  const next = {
    name: req.body.name ?? cur.name,
    type: req.body.type ?? cur.type,
    color: req.body.color !== undefined ? req.body.color : cur.color,
    icon: req.body.icon !== undefined ? req.body.icon : cur.icon,
  };
  await pool.query(
    'UPDATE categories SET name = ?, type = ?, color = ?, icon = ? WHERE id = ? AND user_id = ?',
    [next.name, next.type, next.color, next.icon, req.params.id, req.user.id],
  );
  const [rows] = await pool.query('SELECT * FROM categories WHERE id = ?', [req.params.id]);
  res.json({ category: present(rows[0]) });
}

async function remove(req, res) {
  await getOwn(req);
  await pool.query('DELETE FROM categories WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]);
  res.json({ message: 'Category deleted' });
}

module.exports = { list, create, update, remove };
