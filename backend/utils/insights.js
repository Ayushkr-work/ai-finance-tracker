'use strict';

/**
 * Phase 3 pure helpers: auto-categorisation, affordability, anomaly
 * detection, money-story narrative, challenges/badges, CSV + receipt
 * validation. No DB / no I/O — unit-tested in tests/phase3.test.js.
 */

const { num, round2, percent, budgetStatus, dateOnly } = require('./finance');
const { guessCategory } = require('./quickAdd');
const { formatINR } = require('./assistant');

function normalizeNote(note) {
  return String(note || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Suggest a category from the user's own history first, then keywords.
 * historyRows: [{note, category_id, category_name, count}] (any order).
 * Returns {category_id, category_name, confidence 0..1, source} or null.
 */
function suggestCategoryFromHistory(note, historyRows) {
  const target = normalizeNote(note);
  if (!target) return null;
  const targetWords = new Set(target.split(' ').filter((w) => w.length > 2));
  let best = null;
  for (const row of historyRows || []) {
    const seen = normalizeNote(row.note);
    if (!seen || !row.category_id) continue;
    let score = 0;
    if (seen === target) score = 1;
    else if (seen.includes(target) || target.includes(seen)) score = 0.85;
    else {
      const words = seen.split(' ').filter((w) => w.length > 2);
      const shared = words.filter((w) => targetWords.has(w)).length;
      if (shared && words.length) score = 0.55 + 0.3 * (shared / Math.max(words.length, targetWords.size));
    }
    if (!score) continue;
    const weighted = score * (1 + Math.min(0.15, (Number(row.count) || 1) * 0.02));
    if (!best || weighted > best.weighted) {
      best = {
        weighted,
        category_id: row.category_id,
        category_name: row.category_name,
        confidence: Math.min(0.98, round2(score + Math.min(0.1, (Number(row.count) || 1) * 0.02))),
        source: 'history',
        matched_note: row.note,
        times_used: Number(row.count) || 1,
      };
    }
  }
  if (!best || best.confidence < 0.6) return null;
  const { weighted, ...rest } = best;
  return rest;
}

function keywordSuggestion(note, type) {
  const name = guessCategory(note);
  if (!name) return null;
  if (type === 'income' && !['Salary', 'Freelance'].includes(name)) return null;
  if (type === 'expense' && ['Salary', 'Freelance'].includes(name)) return null;
  return { category_name: name, confidence: 0.72, source: 'keyword' };
}

/**
 * Affordability verdict from deterministic numbers.
 * input: {amount, savings, budgetLeft, walletTotal, income, spent, goals:[enriched]}
 */
function affordability(input) {
  const amount = round2(num(input.amount));
  const savings = round2(num(input.savings));
  const budgetLeft = round2(num(input.budgetLeft));
  const walletTotal = round2(num(input.walletTotal));
  const income = round2(num(input.income));
  const cushion = Math.max(0, savings);
  const afterSavings = round2(savings - amount);
  const afterWallet = round2(walletTotal - amount);
  const monthsToSave = cushion > 0 ? Math.ceil(Math.max(0, amount - cushion) / Math.max(1, cushion)) : null;

  let verdict;
  if (amount <= cushion * 0.5 && amount <= Math.max(walletTotal, amount)) verdict = 'comfortable';
  else if (amount <= cushion + Math.max(0, budgetLeft) && walletTotal >= amount) verdict = 'tight';
  else verdict = 'not_advisable';
  if (walletTotal > 0 && amount > walletTotal) verdict = 'not_advisable';

  const goalImpact = (input.goals || [])
    .filter((g) => g.status !== 'completed' && num(g.required_monthly_saving) > 0)
    .map((g) => {
      const monthly = num(g.required_monthly_saving);
      const delayMonths = round2(amount / monthly);
      return {
        title: g.title,
        required_monthly_saving: round2(monthly),
        delay_months: delayMonths,
        delay_label: delayMonths < 0.5 ? 'under 2 weeks'
          : delayMonths < 1.5 ? 'about a month'
            : `about ${Math.round(delayMonths)} months`,
      };
    })
    .sort((a, b) => b.delay_months - a.delay_months)
    .slice(0, 3);

  const item = input.itemName ? `"${input.itemName}"` : 'This purchase';
  const headline = verdict === 'comfortable'
    ? `Yes — ${item} at ${formatINR(amount)} fits comfortably.`
    : verdict === 'tight'
      ? `Possible, but tight — ${item} at ${formatINR(amount)} will stretch this month.`
      : `Not advisable right now — ${item} at ${formatINR(amount)} would push you into the red.`;
  const detail = `This month you've saved ${formatINR(savings)}`
    + (income > 0 ? ` (${Math.round(percent(savings, income))}% of income)` : '')
    + `, have ${formatINR(budgetLeft)} of budget left and ${formatINR(walletTotal)} across wallets. `
    + (verdict === 'not_advisable' && monthsToSave
      ? `Saving at this month's pace, you'd cover it in about ${monthsToSave} month${monthsToSave === 1 ? '' : 's'}.`
      : `After buying, savings left this month: ${formatINR(afterSavings)}.`);

  return {
    amount, item_name: input.itemName || null, verdict, headline, detail,
    savings, budget_left: budgetLeft, wallet_total: walletTotal,
    after_purchase_savings: afterSavings, after_purchase_wallet: afterWallet,
    savings_rate_percent: income > 0 ? percent(savings, income) : 0,
    months_to_save: monthsToSave, goal_impact: goalImpact,
  };
}

/**
 * Anomaly detection over recent expense transactions.
 * txs: [{id, amount, note, category_id, category_name, transaction_date}]
 * categoryMonthly: [{category_id, category_name, month, amount}] incl current
 * budgets: [{category_id, category_name, spent, limit}] current month
 * opts: {now, currentMonth, dayOfMonth, daysInMonth}
 */
function detectAnomalies(txs, categoryMonthly, budgets, opts = {}) {
  const now = opts.now || new Date();
  const currentMonth = opts.currentMonth;
  const alerts = [];

  // 1) Single transaction far above its category's typical size.
  const byCat = new Map();
  for (const t of txs || []) {
    const key = t.category_id ?? 'none';
    if (!byCat.has(key)) byCat.set(key, []);
    byCat.get(key).push(t);
  }
  for (const list of byCat.values()) {
    if (list.length < 4) continue;
    const amounts = list.map((t) => num(t.amount)).sort((a, b) => a - b);
    const median = amounts[Math.floor(amounts.length / 2)];
    if (median <= 0) continue;
    for (const t of list) {
      const amt = num(t.amount);
      const ageDays = (now - new Date(t.transaction_date)) / 86400000;
      if (amt >= Math.max(median * 3, median + 2000) && amt >= 1000 && ageDays <= 45) {
        alerts.push({
          key: `large-tx-${t.id}`, type: 'large_transaction', severity: amt >= median * 5 ? 'high' : 'medium',
          title: `Unusually large ${t.category_name || 'expense'}`,
          message: `${t.note || t.category_name || 'Expense'} of ${formatINR(amt)} on ${String(t.transaction_date).slice(0, 10)} is about ${Math.round(amt / median)}× your typical ${t.category_name || 'expense'} (${formatINR(median)}).`,
          amount: round2(amt), transaction_id: t.id, date: String(t.transaction_date).slice(0, 10),
        });
      }
    }
  }

  // 2) Category spending spike this month vs previous-months average.
  const monthsByCat = new Map();
  for (const r of categoryMonthly || []) {
    const key = r.category_id ?? r.category_name;
    if (!monthsByCat.has(key)) monthsByCat.set(key, { name: r.category_name, rows: [] });
    monthsByCat.get(key).rows.push(r);
  }
  for (const { name, rows } of monthsByCat.values()) {
    const current = rows.find((r) => r.month === currentMonth);
    const prev = rows.filter((r) => r.month !== currentMonth && num(r.amount) > 0);
    if (!current || prev.length < 2) continue;
    const avg = prev.reduce((s, r) => s + num(r.amount), 0) / prev.length;
    const cur = num(current.amount);
    if (avg >= 500 && cur >= avg * 1.8 && cur - avg >= 1500) {
      alerts.push({
        key: `spike-${current.category_id ?? name}-${currentMonth}`, type: 'category_spike',
        severity: cur >= avg * 2.5 ? 'high' : 'medium',
        title: `${name} spending spiked`,
        message: `You've spent ${formatINR(cur)} on ${name} this month vs a ${formatINR(avg)} average in recent months (${Math.round((cur / avg) * 100)}% of normal).`,
        amount: round2(cur), category_name: name,
      });
    }
  }

  // 3) Duplicate-looking transactions: same amount+note within 3 days.
  const seen = new Map();
  for (const t of [...(txs || [])].sort((a, b) => String(a.transaction_date).localeCompare(String(b.transaction_date)))) {
    const key = `${normalizeNote(t.note)}|${num(t.amount)}`;
    if (!normalizeNote(t.note) || num(t.amount) <= 0) continue;
    const prev = seen.get(key);
    if (prev) {
      const gap = Math.abs(new Date(t.transaction_date) - new Date(prev.transaction_date)) / 86400000;
      if (gap <= 3 && prev.id !== t.id) {
        alerts.push({
          key: `dup-${prev.id}-${t.id}`, type: 'possible_duplicate', severity: 'medium',
          title: 'Possible duplicate expense',
          message: `"${t.note}" (${formatINR(t.amount)}) appears twice within ${Math.max(1, Math.round(gap))} day(s) — ${String(prev.transaction_date).slice(0, 10)} and ${String(t.transaction_date).slice(0, 10)}. Check it isn't entered twice.`,
          amount: round2(num(t.amount)), transaction_id: t.id,
        });
      }
    }
    seen.set(key, t);
  }

  // 4) Budget pace: spent share far ahead of month progress.
  const day = opts.dayOfMonth || now.getDate();
  const daysInMonth = opts.daysInMonth || new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const monthProgress = day / daysInMonth;
  for (const b of budgets || []) {
    const st = budgetStatus(b.spent, b.limit);
    if (st.limit <= 0) continue;
    if (st.state === 'overspent') {
      alerts.push({
        key: `budget-over-${b.category_id}-${currentMonth}`, type: 'budget_overspent', severity: 'high',
        title: `${b.category_name} budget exceeded`,
        message: `${formatINR(st.spent)} spent of ${formatINR(st.limit)} (${Math.round(st.percent)}%) with ${daysInMonth - day} days left in the month.`,
        amount: st.spent, category_name: b.category_name,
      });
    } else if (st.percent >= 80 && monthProgress < 0.6) {
      alerts.push({
        key: `budget-pace-${b.category_id}-${currentMonth}`, type: 'budget_pace', severity: 'medium',
        title: `${b.category_name} budget burning fast`,
        message: `${Math.round(st.percent)}% of the ${formatINR(st.limit)} ${b.category_name} budget is gone with ${Math.round((1 - monthProgress) * 100)}% of the month still left.`,
        amount: st.spent, category_name: b.category_name,
      });
    }
  }

  const rank = { high: 0, medium: 1, low: 2 };
  return alerts.sort((a, b) => rank[a.severity] - rank[b.severity]).slice(0, 12);
}

/** Deterministic monthly money-story narrative from aggregates. */
function moneyStoryNarrative(s) {
  const lines = [];
  const label = s.month_label;
  if (!s.income && !s.spent) {
    return {
      headline: `${label} is a blank page so far`,
      paragraphs: [`No income or spending recorded for ${label} yet. Add a transaction or quick-add one like "250 swiggy" and your story will start writing itself.`],
    };
  }
  const saved = round2(num(s.income) - num(s.spent));
  const rate = s.income > 0 ? Math.round(percent(saved, s.income)) : null;
  const headline = saved >= 0
    ? `${label}: you kept ${formatINR(saved)}${rate != null ? ` (${rate}% of income)` : ''}`
    : `${label}: spending ran ${formatINR(Math.abs(saved))} ahead of income`;
  lines.push(`You earned ${formatINR(s.income)} and spent ${formatINR(s.spent)} in ${label}`
    + (s.prev_spent != null && s.prev_spent > 0
      ? ` — spending was ${s.spent <= s.prev_spent ? 'down' : 'up'} ${formatINR(Math.abs(s.spent - s.prev_spent))} (${Math.abs(Math.round(percent(s.spent - s.prev_spent, s.prev_spent)))}%) versus last month (${formatINR(s.prev_spent)}).`
      : '.'));
  if (s.top_categories && s.top_categories.length) {
    const top = s.top_categories.slice(0, 3)
      .map((c) => `${c.category} ${formatINR(c.amount)} (${Math.round(c.percent)}%)`).join(', ');
    lines.push(`Where it went: ${top}.`);
  }
  if (s.biggest_change) {
    const c = s.biggest_change;
    lines.push(`Biggest change: ${c.category} ${c.delta >= 0 ? 'rose' : 'fell'} by ${formatINR(Math.abs(c.delta))} versus last month.`);
  }
  const wins = (s.budgets || []).filter((b) => b.state === 'ok');
  const misses = (s.budgets || []).filter((b) => b.state === 'overspent');
  if ((s.budgets || []).length) {
    lines.push(misses.length
      ? `Budgets: ${wins.length} on track, but ${misses.map((b) => b.category_name).join(', ')} went over the limit.`
      : `Budgets: all ${s.budgets.length} stayed within limits — clean month.`);
  }
  if (s.no_spend_days != null) {
    lines.push(`You had ${s.no_spend_days} no-spend day${s.no_spend_days === 1 ? '' : 's'} this month`
      + (s.no_spend_streak ? ` and your current streak is ${s.no_spend_streak} day${s.no_spend_streak === 1 ? '' : 's'}.` : '.'));
  }
  const activeGoals = (s.goals || []).filter((g) => g.status !== 'completed');
  if (activeGoals.length) {
    const g = activeGoals[0];
    lines.push(`Closest goal: ${g.title} is ${Math.round(g.progress_percent)}% funded (${formatINR(g.current_amount)} of ${formatINR(g.target_amount)}).`);
  }
  return { headline, paragraphs: lines };
}

/**
 * Savings challenges + badges from current-month aggregates.
 * input: {savings, income, noSpendStreak, noSpendDaysThisMonth, budgets,
 *         goals, transactionCount, categoriesUsed, hasRecurring, hasSplit, walletCount}
 */
function challengesAndBadges(input) {
  const savings = num(input.savings);
  const income = num(input.income);
  const streak = Number(input.noSpendStreak) || 0;
  const underBudget = (input.budgets || []).filter((b) => b.state !== 'overspent').length;
  const totalBudgets = (input.budgets || []).length;

  const challenges = [
    {
      id: 'save-20', title: 'Save 20% this month', icon: 'target',
      description: 'Keep at least a fifth of this month\'s income.',
      progress: income > 0 ? Math.min(100, Math.round(percent(Math.max(0, savings), income * 0.2))) : 0,
      detail: income > 0 ? `${formatINR(Math.max(0, savings))} of ${formatINR(income * 0.2)}` : 'Add income to start',
      done: income > 0 && savings >= income * 0.2,
    },
    {
      id: 'no-spend-3', title: '3-day no-spend streak', icon: 'flame',
      description: 'Three days in a row with zero spending.',
      progress: Math.min(100, Math.round((streak / 3) * 100)),
      detail: `${streak} day${streak === 1 ? '' : 's'} so far`, done: streak >= 3,
    },
    {
      id: 'no-spend-8', title: '8 no-spend days this month', icon: 'calendar',
      description: 'Eight days this month with no expenses at all.',
      progress: Math.min(100, Math.round(((Number(input.noSpendDaysThisMonth) || 0) / 8) * 100)),
      detail: `${Number(input.noSpendDaysThisMonth) || 0} of 8 days`,
      done: (Number(input.noSpendDaysThisMonth) || 0) >= 8,
    },
    {
      id: 'under-budget', title: 'Stay under every budget', icon: 'check',
      description: 'Finish the month inside all category limits.',
      progress: totalBudgets ? Math.round((underBudget / totalBudgets) * 100) : 0,
      detail: totalBudgets ? `${underBudget} of ${totalBudgets} budgets on track` : 'Set a budget to start',
      done: totalBudgets > 0 && underBudget === totalBudgets,
    },
    {
      id: 'save-5000', title: 'Save ₹5,000 this month', icon: 'wallet',
      description: 'A concrete first milestone, whatever you earn.',
      progress: Math.min(100, Math.round(percent(Math.max(0, savings), 5000))),
      detail: `${formatINR(Math.max(0, savings))} of ₹5,000`, done: savings >= 5000,
    },
  ];

  const badges = [
    { id: 'first-steps', title: 'First Steps', description: 'Recorded your first transaction', earned: (input.transactionCount || 0) >= 1 },
    { id: 'tracker', title: 'Consistent Tracker', description: '50+ transactions recorded', earned: (input.transactionCount || 0) >= 50 },
    { id: 'saver', title: 'Super Saver', description: 'Saved 30%+ of income this month', earned: income > 0 && savings >= income * 0.3 },
    { id: 'streak-7', title: 'Week of Willpower', description: '7-day no-spend streak', earned: streak >= 7 },
    { id: 'goal-half', title: 'Halfway Hero', description: 'A goal is 50%+ funded', earned: (input.goals || []).some((g) => num(g.progress_percent) >= 50) },
    { id: 'goal-done', title: 'Goal Crusher', description: 'Completed a savings goal', earned: (input.goals || []).some((g) => g.status === 'completed') },
    { id: 'budget-boss', title: 'Budget Boss', description: '3+ budgets, all within limits', earned: totalBudgets >= 3 && underBudget === totalBudgets },
    { id: 'organised', title: 'Money Organised', description: 'Wallets + recurring + splits in use', earned: (input.walletCount || 0) >= 2 && Boolean(input.hasRecurring) && Boolean(input.hasSplit) },
  ];
  return { challenges, badges };
}

const RECEIPT_MIME = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const MAX_RECEIPT_BYTES = 5 * 1024 * 1024;

/** Validate a base64 receipt image. Returns {ok, error?, buffer?, mimeType?} */
function validateReceiptImage(base64, mimeType) {
  if (!RECEIPT_MIME[mimeType]) return { ok: false, error: 'Only JPG, PNG or WebP receipt images are supported.' };
  if (typeof base64 !== 'string' || !base64) return { ok: false, error: 'No image received.' };
  const clean = base64.replace(/^data:[^;]+;base64,/, '');
  if (!/^[A-Za-z0-9+/=\s]+$/.test(clean)) return { ok: false, error: 'Image data is not valid base64.' };
  let buffer;
  try { buffer = Buffer.from(clean, 'base64'); } catch { return { ok: false, error: 'Could not decode the image.' }; }
  if (!buffer.length) return { ok: false, error: 'Image is empty.' };
  if (buffer.length > MAX_RECEIPT_BYTES) return { ok: false, error: 'Receipt image must be 5 MB or smaller.' };
  const magicOk = mimeType === 'image/jpeg'
    ? buffer[0] === 0xff && buffer[1] === 0xd8
    : mimeType === 'image/png'
      ? buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47
      : buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP';
  if (!magicOk) return { ok: false, error: 'File contents do not match the image type.' };
  return { ok: true, buffer, mimeType, base64: clean };
}

/** Parse Gemini's receipt JSON (tolerant of code fences). */
function parseReceiptExtraction(text) {
  if (!text) return null;
  const cleaned = String(text).replace(/```(?:json)?/gi, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  let data;
  try { data = JSON.parse(cleaned.slice(start, end + 1)); } catch { return null; }
  const amount = num(data.amount ?? data.total);
  const dateRaw = String(data.date || '').slice(0, 10);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(dateRaw) ? dateRaw : null;
  return {
    amount: amount > 0 ? round2(amount) : null,
    date,
    merchant: data.merchant ? String(data.merchant).slice(0, 120) : null,
    category_name: data.category ? String(data.category).slice(0, 100) : null,
    note: data.note ? String(data.note).slice(0, 255) : null,
    confidence: ['high', 'medium', 'low'].includes(data.confidence) ? data.confidence : 'medium',
  };
}

function csvEscape(v) {
  const s = v == null ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function transactionsToCsv(rows) {
  const header = ['Date', 'Type', 'Category', 'Note', 'Amount (INR)', 'Payment method', 'Wallet'];
  const lines = (rows || []).map((r) => [
    dateOnly(r.transaction_date), r.type, r.category_name || 'Uncategorized',
    r.note || '', num(r.amount).toFixed(2), r.payment_method || '', r.wallet_name || '',
  ].map(csvEscape).join(','));
  return [header.join(','), ...lines].join('\r\n') + '\r\n';
}

module.exports = {
  normalizeNote, suggestCategoryFromHistory, keywordSuggestion, affordability,
  detectAnomalies, moneyStoryNarrative, challengesAndBadges,
  validateReceiptImage, parseReceiptExtraction, transactionsToCsv,
  MAX_RECEIPT_BYTES,
};
