'use strict';

const { pool } = require('../config/db');
const { ApiError } = require('../utils/errors');
const {
  num, round2, savingsRate, parseMonth, currentMonthKey, monthRange,
  lastNMonths, buildMonthlyTrend, buildCategoryBreakdown, enrichGoal, budgetStatus, dateOnly,
} = require('../utils/finance');
const { materializeDue } = require('./recurringController');
const { currentStreak, heatmapDays } = require('../utils/streaks');

async function summary(req, res) {
  const month = req.query.month || currentMonthKey();
  const parsed = parseMonth(month);
  if (!parsed) throw new ApiError(400, 'month must be YYYY-MM');
  const range = monthRange(month);
  const userId = req.user.id;
  await materializeDue(userId);
  const trendMonths = lastNMonths(month, 6);
  const trendRange = monthRange(trendMonths[0]);

  const [
    [monthTotals], [yearTotals], [trendRows], [breakdownRows],
    [recent], [goalRows], [budgetRows],
    [paymentRows], [walletRows], [recurringRows], [spendDayRows], [splitRows],
  ] = await Promise.all([
    pool.query(
      `SELECT
         COALESCE(SUM(CASE WHEN type = 'expense' THEN amount END), 0) AS expense,
         COALESCE(SUM(CASE WHEN type = 'income' THEN amount END), 0) AS income
       FROM transactions
       WHERE user_id = ? AND transaction_date >= ? AND transaction_date < ?`,
      [userId, range.start, range.end],
    ),
    pool.query(
      `SELECT COALESCE(SUM(amount), 0) AS expense FROM transactions
       WHERE user_id = ? AND type = 'expense'
         AND transaction_date >= ? AND transaction_date < ?`,
      [userId, `${parsed.year}-01-01`, `${parsed.year + 1}-01-01`],
    ),
    pool.query(
      `SELECT DATE_FORMAT(transaction_date, '%Y-%m') AS month,
              COALESCE(SUM(CASE WHEN type = 'income' THEN amount END), 0) AS income,
              COALESCE(SUM(CASE WHEN type = 'expense' THEN amount END), 0) AS expense
       FROM transactions
       WHERE user_id = ? AND transaction_date >= ? AND transaction_date < ?
       GROUP BY month ORDER BY month ASC`,
      [userId, trendRange.start, range.end],
    ),
    pool.query(
      `SELECT COALESCE(c.name, 'Uncategorized') AS category, t.category_id,
              c.color, COALESCE(SUM(t.amount), 0) AS amount
       FROM transactions t LEFT JOIN categories c ON c.id = t.category_id
       WHERE t.user_id = ? AND t.type = 'expense'
         AND t.transaction_date >= ? AND t.transaction_date < ?
       GROUP BY t.category_id, c.name, c.color ORDER BY amount DESC`,
      [userId, range.start, range.end],
    ),
    pool.query(
      `SELECT t.*, c.name AS category_name, c.color AS category_color, c.icon AS category_icon
       FROM transactions t LEFT JOIN categories c ON c.id = t.category_id
       WHERE t.user_id = ? ORDER BY t.transaction_date DESC, t.id DESC LIMIT 5`,
      [userId],
    ),
    pool.query('SELECT * FROM goals WHERE user_id = ? ORDER BY target_date ASC', [userId]),
    pool.query(
      `SELECT b.id, b.category_id, b.monthly_limit,
              c.name AS category_name, c.color AS category_color,
              COALESCE(SUM(t.amount), 0) AS spent
       FROM budgets b
       JOIN categories c ON c.id = b.category_id
       LEFT JOIN transactions t
         ON t.category_id = b.category_id AND t.user_id = b.user_id
        AND t.type = 'expense'
        AND t.transaction_date >= ? AND t.transaction_date < ?
       WHERE b.user_id = ?
       GROUP BY b.id, b.category_id, b.monthly_limit, c.name, c.color
       ORDER BY c.name ASC`,
      [range.start, range.end, userId],
    ),
    pool.query(
      `SELECT LOWER(REPLACE(COALESCE(payment_method, 'other'), ' ', '_')) AS method,
              COALESCE(SUM(amount), 0) AS amount, COUNT(*) AS count
       FROM transactions
       WHERE user_id = ? AND type = 'expense'
         AND transaction_date >= ? AND transaction_date < ?
       GROUP BY method ORDER BY amount DESC`,
      [userId, range.start, range.end],
    ),
    pool.query(
      `SELECT w.id, w.name, w.type, w.is_default,
         w.opening_balance
           + COALESCE(SUM(CASE WHEN t.type = 'income' THEN t.amount END), 0)
           - COALESCE(SUM(CASE WHEN t.type = 'expense' THEN t.amount END), 0) AS balance
       FROM wallets w LEFT JOIN transactions t ON t.wallet_id = w.id
       WHERE w.user_id = ? GROUP BY w.id ORDER BY w.is_default DESC, w.created_at ASC`,
      [userId],
    ),
    pool.query(
      `SELECT r.id, r.name, r.amount, r.frequency, r.next_due_date, r.auto_add,
              c.name AS category_name
       FROM recurring_expenses r LEFT JOIN categories c ON c.id = r.category_id
       WHERE r.user_id = ? AND r.is_active = 1
       ORDER BY r.next_due_date ASC LIMIT 5`,
      [userId],
    ),
    pool.query(
      `SELECT DATE_FORMAT(transaction_date, '%Y-%m-%d') AS day, SUM(amount) AS amount
       FROM transactions WHERE user_id = ? AND type = 'expense'
         AND transaction_date >= DATE_SUB(CURDATE(), INTERVAL 200 DAY)
       GROUP BY day`,
      [userId],
    ),
    pool.query(
      `SELECT COALESCE(SUM(share_amount), 0) AS owed FROM split_participants
       WHERE user_id = ? AND settled = 0`,
      [userId],
    ),
  ]);

  const spentThisMonth = round2(num(monthTotals[0].expense));
  const incomeThisMonth = round2(num(monthTotals[0].income));
  const budgets = budgetRows.map((row) => ({
    id: row.id, category_id: row.category_id, category_name: row.category_name,
    category_color: row.category_color, ...budgetStatus(row.spent, row.monthly_limit),
  }));
  const totalBudget = round2(budgets.reduce((s, b) => s + b.limit, 0));
  const budgetSpent = round2(budgets.reduce((s, b) => s + b.spent, 0));
  const goals = goalRows.map((g) => enrichGoal(g));

  res.json({
    month,
    spent_this_month: spentThisMonth,
    spent_this_year: round2(num(yearTotals[0].expense)),
    income_this_month: incomeThisMonth,
    savings: round2(incomeThisMonth - spentThisMonth),
    savings_rate_percent: savingsRate(incomeThisMonth, spentThisMonth),
    total_budget: totalBudget,
    budget_left: round2(totalBudget - budgetSpent),
    monthly_trend: buildMonthlyTrend(trendMonths, trendRows),
    category_breakdown: buildCategoryBreakdown(breakdownRows),
    recent_transactions: recent.map((t) => ({ ...t, amount: num(t.amount) })),
    goals,
    goals_summary: {
      count: goals.length,
      total_target: round2(goals.reduce((s, g) => s + g.target_amount, 0)),
      total_saved: round2(goals.reduce((s, g) => s + g.current_amount, 0)),
      on_track: goals.filter((g) => g.status === 'on_track').length,
      behind: goals.filter((g) => g.status === 'behind').length,
      completed: goals.filter((g) => g.status === 'completed').length,
    },
    budgets,
    payment_breakdown: (() => {
      const total = paymentRows.reduce((sum, r) => sum + num(r.amount), 0);
      return paymentRows.map((r) => ({
        method: r.method, amount: round2(num(r.amount)),
        count: Number(r.count), percent: total ? round2((num(r.amount) / total) * 100) : 0,
      }));
    })(),
    wallets: walletRows.map((w) => ({
      id: w.id, name: w.name, type: w.type, is_default: Boolean(w.is_default),
      balance: round2(num(w.balance)),
    })),
    total_wallet_balance: round2(walletRows.reduce((sum, w) => sum + num(w.balance), 0)),
    upcoming_recurring: recurringRows.map((r) => ({
      id: r.id, name: r.name, amount: num(r.amount), frequency: r.frequency,
      next_due_date: dateOnly(r.next_due_date),
      auto_add: Boolean(r.auto_add), category_name: r.category_name,
    })),
    no_spend_streak: currentStreak(
      Object.fromEntries(spendDayRows.map((r) => [r.day, num(r.amount)])),
    ),
    spend_heatmap: heatmapDays(
      Object.fromEntries(spendDayRows.map((r) => [r.day, num(r.amount)])), 119,
    ),
    splits_owed_to_you: round2(num(splitRows[0].owed)),
    budgets_summary: {
      count: budgets.length,
      total_budget: totalBudget,
      total_spent: budgetSpent,
      budget_left: round2(totalBudget - budgetSpent),
      overspent: budgets.filter((b) => b.state === 'overspent').length,
      warning: budgets.filter((b) => b.state === 'warning').length,
    },
  });
}

module.exports = { summary };
