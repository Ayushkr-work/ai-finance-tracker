'use strict';

const { pool } = require('../config/db');
const { ApiError } = require('../utils/errors');
const { enrichGoal, num } = require('../utils/finance');

async function getOwnGoal(userId, id) {
  const [rows] = await pool.query('SELECT * FROM goals WHERE id = ? AND user_id = ?', [id, userId]);
  if (!rows.length) throw new ApiError(404, 'Goal not found');
  return rows[0];
}

async function list(req, res) {
  const [rows] = await pool.query(
    'SELECT * FROM goals WHERE user_id = ? ORDER BY target_date ASC', [req.user.id],
  );
  res.json({ goals: rows.map((g) => enrichGoal(g)) });
}

async function create(req, res) {
  const { title, target_amount: target, current_amount: current, target_date: date, color } = req.body;
  const [result] = await pool.query(
    `INSERT INTO goals (user_id, title, target_amount, current_amount, target_date, color)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [req.user.id, title, target, current ?? 0, date, color ?? null],
  );
  const goal = await getOwnGoal(req.user.id, result.insertId);
  res.status(201).json({ goal: enrichGoal(goal) });
}

async function update(req, res) {
  const cur = await getOwnGoal(req.user.id, req.params.id);
  const next = {
    title: req.body.title ?? cur.title,
    target_amount: req.body.target_amount ?? cur.target_amount,
    current_amount: req.body.current_amount ?? cur.current_amount,
    target_date: req.body.target_date ?? cur.target_date,
    color: req.body.color !== undefined ? req.body.color : cur.color,
  };
  await pool.query(
    `UPDATE goals SET title = ?, target_amount = ?, current_amount = ?, target_date = ?, color = ?
     WHERE id = ? AND user_id = ?`,
    [next.title, next.target_amount, next.current_amount, next.target_date, next.color,
      req.params.id, req.user.id],
  );
  res.json({ goal: enrichGoal(await getOwnGoal(req.user.id, req.params.id)) });
}

async function remove(req, res) {
  const [result] = await pool.query(
    'DELETE FROM goals WHERE id = ? AND user_id = ?', [req.params.id, req.user.id],
  );
  if (!result.affectedRows) throw new ApiError(404, 'Goal not found');
  res.json({ message: 'Goal deleted' });
}

async function addContribution(req, res) {
  const goal = await getOwnGoal(req.user.id, req.params.id);
  const { amount, note } = req.body;
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [result] = await conn.query(
      'INSERT INTO goal_contributions (goal_id, user_id, amount, note) VALUES (?, ?, ?, ?)',
      [goal.id, req.user.id, amount, note ?? null],
    );
    await conn.query(
      'UPDATE goals SET current_amount = current_amount + ? WHERE id = ? AND user_id = ?',
      [amount, goal.id, req.user.id],
    );
    const [contributions] = await conn.query(
      'SELECT * FROM goal_contributions WHERE id = ?', [result.insertId],
    );
    await conn.commit();
    const updated = await getOwnGoal(req.user.id, goal.id);
    res.status(201).json({
      goal: enrichGoal(updated),
      contribution: { ...contributions[0], amount: num(contributions[0].amount) },
    });
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

async function listContributions(req, res) {
  const goal = await getOwnGoal(req.user.id, req.params.id);
  const [rows] = await pool.query(
    'SELECT * FROM goal_contributions WHERE goal_id = ? AND user_id = ? ORDER BY created_at DESC',
    [goal.id, req.user.id],
  );
  res.json({ contributions: rows.map((r) => ({ ...r, amount: num(r.amount) })) });
}

module.exports = { list, create, update, remove, addContribution, listContributions };
