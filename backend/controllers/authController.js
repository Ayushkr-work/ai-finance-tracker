'use strict';

const bcrypt = require('bcryptjs');
const { pool, seedDefaultCategories } = require('../config/db');
const { signToken } = require('../middleware/auth');
function apiError(status, message) { const err = new Error(message); err.status = status; return err; }

function publicUser(row) {
  return { id: row.id, name: row.name, email: row.email, created_at: row.created_at };
}

async function register(req, res) {
  const { name, email, password } = req.body;
  const [existing] = await pool.query('SELECT id FROM users WHERE email = ?', [email]);
  if (existing.length) {
    throw apiError(409, 'An account with this email already exists');
  }
  const hash = await bcrypt.hash(password, 10);
  const [result] = await pool.query(
    'INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)',
    [name, email, hash],
  );
  await seedDefaultCategories(result.insertId);
  const [rows] = await pool.query('SELECT * FROM users WHERE id = ?', [result.insertId]);
  const user = rows[0];
  res.status(201).json({ token: signToken(user), user: publicUser(user) });
}

async function login(req, res) {
  const { email, password } = req.body;
  const [rows] = await pool.query('SELECT * FROM users WHERE email = ?', [email]);
  const user = rows[0];
  if (!user || !(await bcrypt.compare(password, user.password_hash))) {
    throw apiError(401, 'Invalid email or password');
  }
  res.json({ token: signToken(user), user: publicUser(user) });
}

async function me(req, res) {
  const [rows] = await pool.query('SELECT * FROM users WHERE id = ?', [req.user.id]);
  if (!rows.length) throw apiError(404, 'User not found');
  res.json({ user: publicUser(rows[0]) });
}

module.exports = { register, login, me };
