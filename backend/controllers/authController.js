'use strict';

const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { pool } = require('../config/db');
const { signToken } = require('../middleware/auth');
const { ApiError } = require('../utils/errors');
const { seedDemoData, seedDemoPhase2, seedDemoPhase3 } = require('../utils/demoSeed');

const DEMO_EMAIL = 'demo@finance.local';

function publicUser(row) {
  return {
    id: row.id, name: row.name, email: row.email,
    is_demo: Boolean(row.is_demo), created_at: row.created_at,
  };
}

async function register(req, res) {
  const { name, email, password } = req.body;
  const [existing] = await pool.query('SELECT id FROM users WHERE email = ?', [email]);
  if (existing.length) throw new ApiError(409, 'An account with this email already exists');
  const hash = await bcrypt.hash(password, 10);
  const [result] = await pool.query(
    'INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)', [name, email, hash],
  );
  await pool.query(
    "INSERT INTO wallets (user_id, name, type, opening_balance, is_default) VALUES (?, 'Main Wallet', 'bank', 0, 1)",
    [result.insertId],
  );
  const user = { id: result.insertId, name, email, is_demo: false };
  res.status(201).json({ token: signToken(user), user });
}

async function login(req, res) {
  const { email, password } = req.body;
  const [rows] = await pool.query('SELECT * FROM users WHERE email = ?', [email]);
  const user = rows[0];
  // Same message either way — don't reveal whether the email exists.
  if (!user || !(await bcrypt.compare(password, user.password_hash))) {
    throw new ApiError(401, 'Invalid email or password');
  }
  res.json({ token: signToken(user), user: publicUser(user) });
}

/** Idempotent: creates + seeds the demo user once, then just logs in. */
async function demo(req, res) {
  let [rows] = await pool.query('SELECT * FROM users WHERE email = ?', [DEMO_EMAIL]);
  let user = rows[0];
  if (!user) {
    // Random unusable password: demo access is only via this endpoint.
    const hash = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10);
    const [result] = await pool.query(
      'INSERT INTO users (name, email, password_hash, is_demo) VALUES (?, ?, ?, 1)',
      ['Demo User', DEMO_EMAIL, hash],
    );
    [rows] = await pool.query('SELECT * FROM users WHERE id = ?', [result.insertId]);
    user = rows[0];
  }
  const [[{ count }]] = await pool.query(
    'SELECT COUNT(*) AS count FROM transactions WHERE user_id = ?', [user.id],
  );
  if (Number(count) === 0) await seedDemoData(pool, user.id);
  const [[{ walletCount }]] = await pool.query(
    'SELECT COUNT(*) AS walletCount FROM wallets WHERE user_id = ?', [user.id],
  );
  if (Number(walletCount) === 0) await seedDemoPhase2(pool, user.id);
  await seedDemoPhase3(pool, user.id);
  res.json({ token: signToken(user), user: publicUser(user) });
}

async function me(req, res) {
  const [rows] = await pool.query('SELECT * FROM users WHERE id = ?', [req.user.id]);
  if (!rows.length) throw new ApiError(404, 'User not found');
  res.json({ user: publicUser(rows[0]) });
}

module.exports = { register, login, demo, me };
