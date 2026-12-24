'use strict';

const mysql = require('mysql2/promise');

const DB_NAME = process.env.DB_NAME || 'ai_finance_tracker';
if (!/^[A-Za-z0-9_]+$/.test(DB_NAME)) {
  throw new Error('DB_NAME must contain only letters, numbers and underscores');
}

const baseConfig = {
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  // Local MySQL 8 uses caching_sha2_password; without TLS the driver needs
  // the server RSA key to send the password. Safe on localhost; for a
  // remote database use TLS (ssl option) instead.
  allowPublicKeyRetrieval: true,
};

const pool = mysql.createPool({
  ...baseConfig,
  database: DB_NAME,
  waitForConnections: true,
  connectionLimit: Number(process.env.DB_POOL_LIMIT || 10),
  decimalNumbers: false, // DECIMAL comes back as string; utils/finance num() coerces
});

const DEFAULT_CATEGORIES = [
  { name: 'Salary', type: 'income', color: '#16a34a', icon: 'briefcase' },
  { name: 'Freelance', type: 'income', color: '#059669', icon: 'laptop' },
  { name: 'Other Income', type: 'income', color: '#65a30d', icon: 'plus-circle' },
  { name: 'Food & Dining', type: 'expense', color: '#f97316', icon: 'utensils' },
  { name: 'Groceries', type: 'expense', color: '#84cc16', icon: 'shopping-basket' },
  { name: 'Transport', type: 'expense', color: '#0ea5e9', icon: 'car' },
  { name: 'Shopping', type: 'expense', color: '#ec4899', icon: 'shopping-bag' },
  { name: 'Bills & Utilities', type: 'expense', color: '#6366f1', icon: 'receipt' },
  { name: 'Rent', type: 'expense', color: '#8b5cf6', icon: 'home' },
  { name: 'Entertainment', type: 'expense', color: '#eab308', icon: 'film' },
  { name: 'Health', type: 'expense', color: '#ef4444', icon: 'heart-pulse' },
  { name: 'Education', type: 'expense', color: '#14b8a6', icon: 'graduation-cap' },
  { name: 'Travel', type: 'expense', color: '#06b6d4', icon: 'plane' },
  { name: 'Other', type: 'both', color: '#64748b', icon: 'circle-dot' },
];

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
     id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
     name VARCHAR(120) NOT NULL,
     email VARCHAR(255) NOT NULL UNIQUE,
     password_hash VARCHAR(255) NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
   ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS categories (
     id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
     user_id INT UNSIGNED NULL,
     name VARCHAR(100) NOT NULL,
     type ENUM('income','expense','both') NOT NULL DEFAULT 'expense',
     color VARCHAR(20) NULL,
     icon VARCHAR(60) NULL,
     is_default TINYINT(1) NOT NULL DEFAULT 0,
     created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
     INDEX idx_categories_user (user_id),
     CONSTRAINT fk_categories_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
   ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS transactions (
     id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
     user_id INT UNSIGNED NOT NULL,
     category_id INT UNSIGNED NULL,
     type ENUM('income','expense') NOT NULL,
     amount DECIMAL(12,2) NOT NULL,
     note VARCHAR(255) NULL,
     transaction_date DATE NOT NULL,
     payment_method VARCHAR(50) NULL,
     created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
     INDEX idx_tx_user_date (user_id, transaction_date),
     INDEX idx_tx_user_type (user_id, type),
     INDEX idx_tx_category (category_id),
     CONSTRAINT fk_tx_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
     CONSTRAINT fk_tx_category FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL
   ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS goals (
     id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
     user_id INT UNSIGNED NOT NULL,
     title VARCHAR(150) NOT NULL,
     target_amount DECIMAL(12,2) NOT NULL,
     current_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
     target_date DATE NOT NULL,
     color VARCHAR(20) NULL,
     created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
     INDEX idx_goals_user (user_id),
     CONSTRAINT fk_goals_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
   ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS goal_contributions (
     id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
     goal_id INT UNSIGNED NOT NULL,
     user_id INT UNSIGNED NOT NULL,
     amount DECIMAL(12,2) NOT NULL,
     note VARCHAR(255) NULL,
     created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
     INDEX idx_gc_goal (goal_id),
     INDEX idx_gc_user (user_id),
     CONSTRAINT fk_gc_goal FOREIGN KEY (goal_id) REFERENCES goals(id) ON DELETE CASCADE,
     CONSTRAINT fk_gc_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
   ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS budgets (
     id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
     user_id INT UNSIGNED NOT NULL,
     category_id INT UNSIGNED NOT NULL,
     monthly_limit DECIMAL(12,2) NOT NULL,
     created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
     UNIQUE KEY uq_budget_user_category (user_id, category_id),
     CONSTRAINT fk_budgets_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
     CONSTRAINT fk_budgets_category FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE CASCADE
   ) ENGINE=InnoDB`,
  // ---- wallets, recurring expenses, splits ----
  `CREATE TABLE IF NOT EXISTS wallets (
     id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
     user_id INT UNSIGNED NOT NULL,
     name VARCHAR(100) NOT NULL,
     type ENUM('cash','bank','upi','card') NOT NULL DEFAULT 'bank',
     opening_balance DECIMAL(12,2) NOT NULL DEFAULT 0,
     is_default TINYINT(1) NOT NULL DEFAULT 0,
     created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
     INDEX idx_wallets_user (user_id),
     CONSTRAINT fk_wallets_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
   ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS recurring_expenses (
     id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
     user_id INT UNSIGNED NOT NULL,
     name VARCHAR(150) NOT NULL,
     amount DECIMAL(12,2) NOT NULL,
     category_id INT UNSIGNED NULL,
     wallet_id INT UNSIGNED NULL,
     payment_method VARCHAR(50) NULL,
     frequency ENUM('weekly','monthly') NOT NULL DEFAULT 'monthly',
     next_due_date DATE NOT NULL,
     auto_add TINYINT(1) NOT NULL DEFAULT 1,
     is_active TINYINT(1) NOT NULL DEFAULT 1,
     last_generated_date DATE NULL,
     created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
     INDEX idx_recurring_user (user_id),
     CONSTRAINT fk_recurring_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
     CONSTRAINT fk_recurring_category FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL,
     CONSTRAINT fk_recurring_wallet FOREIGN KEY (wallet_id) REFERENCES wallets(id) ON DELETE SET NULL
   ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS splits (
     id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
     user_id INT UNSIGNED NOT NULL,
     title VARCHAR(150) NOT NULL,
     total_amount DECIMAL(12,2) NOT NULL,
     split_date DATE NOT NULL,
     note VARCHAR(255) NULL,
     created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
     INDEX idx_splits_user (user_id),
     CONSTRAINT fk_splits_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
   ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS split_participants (
     id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
     split_id INT UNSIGNED NOT NULL,
     user_id INT UNSIGNED NOT NULL,
     name VARCHAR(100) NOT NULL,
     share_amount DECIMAL(12,2) NOT NULL,
     settled TINYINT(1) NOT NULL DEFAULT 0,
     settled_at TIMESTAMP NULL,
     INDEX idx_sp_split (split_id),
     CONSTRAINT fk_sp_split FOREIGN KEY (split_id) REFERENCES splits(id) ON DELETE CASCADE,
     CONSTRAINT fk_sp_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
   ) ENGINE=InnoDB`,
  // ---- dismissed anomaly alerts ----
  `CREATE TABLE IF NOT EXISTS anomaly_dismissals (
     id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
     user_id INT UNSIGNED NOT NULL,
     anomaly_key VARCHAR(191) NOT NULL,
     dismissed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
     UNIQUE KEY uq_anomaly_user_key (user_id, anomaly_key),
     CONSTRAINT fk_anomaly_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
   ) ENGINE=InnoDB`,
];

/**
 * Migrations for databases created by earlier versions.
 * Columns are added or removed only when information_schema says they
 * so existing data is never touched.
 */
async function runMigrations() {
  const additions = [
    ['transactions', 'wallet_id',
      `ALTER TABLE transactions ADD COLUMN wallet_id INT UNSIGNED NULL,
       ADD INDEX idx_tx_wallet (wallet_id),
       ADD CONSTRAINT fk_tx_wallet FOREIGN KEY (wallet_id) REFERENCES wallets(id) ON DELETE SET NULL`],
    ['transactions', 'recurring_id',
      `ALTER TABLE transactions ADD COLUMN recurring_id INT UNSIGNED NULL,
       ADD INDEX idx_tx_recurring (recurring_id),
       ADD CONSTRAINT fk_tx_recurring FOREIGN KEY (recurring_id) REFERENCES recurring_expenses(id) ON DELETE SET NULL`],
  ];
  for (const [table, column, ddl] of additions) {
    // eslint-disable-next-line no-await-in-loop
    const [rows] = await pool.query(
      `SELECT COUNT(*) AS n FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
      [DB_NAME, table, column],
    );
    if (Number(rows[0].n) === 0) {
      // eslint-disable-next-line no-await-in-loop
      await pool.query(ddl);
    }
  }

  // A shared preview account was removed: purge any legacy users flagged
  // for it (their rows cascade) and drop the flag for good.
  const [legacyCols] = await pool.query(
    'SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?',
    [DB_NAME, 'users', 'is_demo'],
  );
  if (Number(legacyCols[0].n) > 0) {
    await pool.query('DELETE FROM users WHERE is_demo = 1');
    await pool.query('ALTER TABLE users DROP COLUMN is_demo');
  }
}

async function seedDefaultCategories() {
  for (const cat of DEFAULT_CATEGORIES) {
    const [rows] = await pool.query(
      'SELECT id FROM categories WHERE is_default = 1 AND name = ? LIMIT 1', [cat.name],
    );
    if (rows.length === 0) {
      await pool.query(
        'INSERT INTO categories (user_id, name, type, color, icon, is_default) VALUES (NULL, ?, ?, ?, ?, 1)',
        [cat.name, cat.type, cat.color, cat.icon],
      );
    }
  }
}

/** Create database (if needed), tables, and default categories. Called on startup. */
async function initSchema() {
  const conn = await mysql.createConnection(baseConfig);
  try {
    await conn.query(`CREATE DATABASE IF NOT EXISTS \`${DB_NAME}\``);
  } finally {
    await conn.end();
  }
  for (const stmt of SCHEMA) {
    // eslint-disable-next-line no-await-in-loop
    await pool.query(stmt);
  }
  await runMigrations();
  await seedDefaultCategories();
}

module.exports = { pool, initSchema, DEFAULT_CATEGORIES, seedDefaultCategories };
