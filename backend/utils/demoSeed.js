'use strict';

/**
 * Seeds realistic demo data relative to the current date:
 * 6 months (incl. current) of income/expenses, 3 goals with contributions,
 * and budgets for the main expense categories. Idempotent at the caller level:
 * auth controller only calls this when the demo user has no transactions.
 */

function dateStr(year, monthIndex, day) {
  const d = new Date(year, monthIndex, day);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

async function seedDemoData(pool, userId, now = new Date()) {
  const [cats] = await pool.query('SELECT id, name FROM categories WHERE is_default = 1');
  const cat = Object.fromEntries(cats.map((c) => [c.name, c.id]));

  const tx = []; // [category, type, amount, note, date, payment_method]
  // Deterministic variation per month so data looks lived-in, not cloned.
  const vary = (base, i, step) => Math.round(base + ((i * step) % 7 - 3) * (base * 0.04));

  for (let offset = 5; offset >= 0; offset -= 1) {
    const i = 5 - offset; // 0 = oldest, 5 = current month
    const base = new Date(now.getFullYear(), now.getMonth() - offset, 1);
    const y = base.getFullYear();
    const m = base.getMonth();
    const maxDay = offset === 0 ? now.getDate() : 28;
    const day = (d) => dateStr(y, m, Math.min(d, maxDay));

    tx.push(['Salary', 'income', 75000 + (i >= 3 ? 3000 : 0), 'Monthly salary', day(1), 'bank_transfer']);
    if (i % 2 === 1) tx.push(['Freelance', 'income', vary(12000, i, 3), 'Freelance project payout', day(14), 'bank_transfer']);
    if (i === 4) tx.push(['Other Income', 'income', 5000, 'Sold old phone', day(20), 'upi']);

    tx.push(['Rent', 'expense', 18000, 'House rent', day(2), 'bank_transfer']);
    tx.push(['Bills & Utilities', 'expense', vary(3200, i, 2), 'Electricity + internet', day(6), 'upi']);
    tx.push(['Bills & Utilities', 'expense', 999, 'Mobile + OTT subscriptions', day(9), 'card']);
    tx.push(['Groceries', 'expense', vary(4200, i, 3), 'Monthly groceries', day(4), 'card']);
    tx.push(['Groceries', 'expense', vary(2600, i, 5), 'Groceries top-up', day(18), 'upi']);
    tx.push(['Food & Dining', 'expense', vary(1800, i, 4), 'Eating out with friends', day(8), 'upi']);
    tx.push(['Food & Dining', 'expense', vary(1400, i, 6), 'Food delivery', day(21), 'upi']);
    tx.push(['Food & Dining', 'expense', vary(650, i, 2), 'Coffee & snacks', day(25), 'upi']);
    tx.push(['Transport', 'expense', vary(2800, i, 3), 'Fuel', day(11), 'card']);
    tx.push(['Transport', 'expense', vary(900, i, 4), 'Cab rides', day(23), 'upi']);
    tx.push(['Shopping', 'expense', vary(3500, i, 5), i % 2 ? 'Clothes' : 'Electronics accessories', day(16), 'card']);
    tx.push(['Entertainment', 'expense', vary(1200, i, 3), 'Movies & games', day(19), 'upi']);
    if (i % 3 === 0) tx.push(['Health', 'expense', vary(1500, i, 2), 'Pharmacy / checkup', day(13), 'card']);
    if (i % 2 === 0) tx.push(['Education', 'expense', 1999, 'Online course', day(15), 'card']);
    if (i === 2) tx.push(['Travel', 'expense', 14500, 'Weekend trip', day(24), 'card']);
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    for (const [name, type, amount, note, date, method] of tx) {
      // eslint-disable-next-line no-await-in-loop
      await conn.query(
        `INSERT INTO transactions (user_id, category_id, type, amount, note, transaction_date, payment_method)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [userId, cat[name] || null, type, amount, note, date, method],
      );
    }

    const goals = [
      { title: 'Emergency Fund', target: 300000, current: 135000, monthsAhead: 9, color: '#16a34a', parts: [30000, 25000, 25000, 30000, 25000] },
      { title: 'New Laptop', target: 90000, current: 54000, monthsAhead: 4, color: '#0ea5e9', parts: [15000, 12000, 12000, 15000] },
      { title: 'Goa Vacation', target: 80000, current: 16000, monthsAhead: 7, color: '#f97316', parts: [8000, 8000] },
    ];
    for (const g of goals) {
      const targetDate = dateStr(now.getFullYear(), now.getMonth() + g.monthsAhead, 15);
      // eslint-disable-next-line no-await-in-loop
      const [res] = await conn.query(
        `INSERT INTO goals (user_id, title, target_amount, current_amount, target_date, color)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [userId, g.title, g.target, g.current, targetDate, g.color],
      );
      for (let p = 0; p < g.parts.length; p += 1) {
        const when = new Date(now.getFullYear(), now.getMonth() - (g.parts.length - 1 - p), 5);
        // eslint-disable-next-line no-await-in-loop
        await conn.query(
          `INSERT INTO goal_contributions (goal_id, user_id, amount, note, created_at)
           VALUES (?, ?, ?, ?, ?)`,
          [res.insertId, userId, g.parts[p], 'Monthly saving', when],
        );
      }
    }

    const budgets = [
      ['Food & Dining', 6000], ['Groceries', 8000], ['Transport', 5000],
      ['Shopping', 6000], ['Entertainment', 3000], ['Bills & Utilities', 6000],
    ];
    for (const [name, limit] of budgets) {
      if (cat[name]) {
        // eslint-disable-next-line no-await-in-loop
        await conn.query(
          `INSERT INTO budgets (user_id, category_id, monthly_limit) VALUES (?, ?, ?)
           ON DUPLICATE KEY UPDATE monthly_limit = VALUES(monthly_limit)`,
          [userId, cat[name], limit],
        );
      }
    }
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}


/**
 * Phase 2 demo extras: wallets (existing demo transactions get assigned by
 * payment method), recurring expenses and a split. Called once when the demo
 * user has no wallets, so Phase 1 demo accounts upgrade in place.
 */
async function seedDemoPhase2(pool, userId, now = new Date()) {
  const [cats] = await pool.query('SELECT id, name FROM categories WHERE is_default = 1');
  const cat = Object.fromEntries(cats.map((c) => [c.name, c.id]));

  const wallets = [
    ['HDFC Bank', 'bank', 42000, 1],
    ['UPI Wallet', 'upi', 6500, 0],
    ['Cash', 'cash', 2500, 0],
  ];
  const walletId = {};
  for (const [name, type, opening, isDefault] of wallets) {
    // eslint-disable-next-line no-await-in-loop
    const [res] = await pool.query(
      'INSERT INTO wallets (user_id, name, type, opening_balance, is_default) VALUES (?, ?, ?, ?, ?)',
      [userId, name, type, opening, isDefault],
    );
    walletId[type] = res.insertId;
  }
  // Assign existing demo transactions to a wallet by payment method.
  await pool.query(
    `UPDATE transactions SET wallet_id = CASE
       WHEN LOWER(payment_method) = 'upi' THEN ?
       WHEN LOWER(payment_method) = 'cash' THEN ?
       ELSE ? END
     WHERE user_id = ? AND wallet_id IS NULL`,
    [walletId.upi, walletId.cash, walletId.bank, userId],
  );

  const inDays = (n) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + n);
    return dateStr(d.getFullYear(), d.getMonth(), d.getDate());
  };
  const recurring = [
    ['House rent', 18000, 'Rent', walletId.bank, 'bank_transfer', 'monthly', inDays(9)],
    ['Netflix + Spotify', 848, 'Bills & Utilities', walletId.bank, 'card', 'monthly', inDays(4)],
    ['Gym membership', 1200, 'Health', walletId.upi, 'upi', 'monthly', inDays(12)],
    ['Weekly groceries', 1800, 'Groceries', walletId.upi, 'upi', 'weekly', inDays(2)],
  ];
  for (const [name, amount, category, wid, method, frequency, due] of recurring) {
    // eslint-disable-next-line no-await-in-loop
    await pool.query(
      `INSERT INTO recurring_expenses
         (user_id, name, amount, category_id, wallet_id, payment_method, frequency, next_due_date, auto_add)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      [userId, name, amount, cat[category] || null, wid, method, frequency, due],
    );
  }

  const [splitRes] = await pool.query(
    'INSERT INTO splits (user_id, title, total_amount, split_date, note) VALUES (?, ?, ?, ?, ?)',
    [userId, 'Dinner with friends', 2400, inDays(-3), 'Paid the full bill'],
  );
  const participants = [['Rahul', 800, 0], ['Priya', 800, 1]];
  for (const [name, share, settled] of participants) {
    // eslint-disable-next-line no-await-in-loop
    await pool.query(
      `INSERT INTO split_participants (split_id, user_id, name, share_amount, settled, settled_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [splitRes.insertId, userId, name, share, settled, settled ? now : null],
    );
  }
}

/**
 * Phase 3 demo extra: one unusually large current-month purchase so anomaly
 * alerts + the money story have something real to talk about. Idempotent
 * via its note marker; upgrades existing demo accounts in place.
 */
async function seedDemoPhase3(pool, userId, now = new Date()) {
  const [[{ count }]] = await pool.query(
    "SELECT COUNT(*) AS count FROM transactions WHERE user_id = ? AND note = 'New headphones (sale)'",
    [userId],
  );
  if (Number(count) > 0) return;
  const [cats] = await pool.query("SELECT id FROM categories WHERE is_default = 1 AND name = 'Shopping'");
  const [wallets] = await pool.query(
    'SELECT id FROM wallets WHERE user_id = ? ORDER BY is_default DESC LIMIT 1', [userId],
  );
  const day = Math.max(1, now.getDate() - 2);
  await pool.query(
    `INSERT INTO transactions (user_id, category_id, wallet_id, type, amount, note, transaction_date, payment_method)
     VALUES (?, ?, ?, 'expense', 12999, 'New headphones (sale)', ?, 'card')`,
    [userId, cats[0]?.id || null, wallets[0]?.id || null,
      dateStr(now.getFullYear(), now.getMonth(), day)],
  );
}

module.exports = { seedDemoData, seedDemoPhase2, seedDemoPhase3 };
