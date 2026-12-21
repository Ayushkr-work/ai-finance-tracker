'use strict';

const { pool } = require('../config/db');
const { ApiError } = require('../utils/errors');
const {
  num, round2, savingsRate, currentMonthKey, monthRange, parseMonth,
  buildCategoryBreakdown, enrichGoal, budgetStatus, dateOnly,
} = require('../utils/finance');
const {
  suggestCategoryFromHistory, keywordSuggestion, affordability,
  detectAnomalies, moneyStoryNarrative, challengesAndBadges,
  validateReceiptImage, parseReceiptExtraction, transactionsToCsv,
} = require('../utils/insights');
const { hasGeminiKey, geminiGenerate } = require('../utils/gemini');
const { parseQuickAdd } = require('../utils/quickAdd');
const { fallbackAnswer, formatINR } = require('../utils/assistant');
const { currentStreak } = require('../utils/streaks');
const { generateMonthlyPdf } = require('../utils/pdfReport');
const { materializeDue } = require('./recurringController');

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'];

/**
 * Compact, real-numbers-only summary of the user's finances.
 * This is all the AI ever sees — aggregates, never raw account data.
 */
async function buildAssistantSummary(userId, now = new Date()) {
  const month = currentMonthKey(now);
  const range = monthRange(month);
  const year = now.getFullYear();

  const [
    [monthTotals], [yearTotals], [breakdownRows], [budgetRows],
    [goalRows], [walletRows], [recurringRows], [topNotes], [spendDays],
  ] = await Promise.all([
    pool.query(
      `SELECT COALESCE(SUM(CASE WHEN type = 'expense' THEN amount END), 0) AS expense,
              COALESCE(SUM(CASE WHEN type = 'income' THEN amount END), 0) AS income
       FROM transactions WHERE user_id = ? AND transaction_date >= ? AND transaction_date < ?`,
      [userId, range.start, range.end],
    ),
    pool.query(
      `SELECT COALESCE(SUM(amount), 0) AS expense FROM transactions
       WHERE user_id = ? AND type = 'expense' AND transaction_date >= ? AND transaction_date < ?`,
      [userId, `${year}-01-01`, `${year + 1}-01-01`],
    ),
    pool.query(
      `SELECT COALESCE(c.name, 'Uncategorized') AS category, t.category_id, c.color,
              COALESCE(SUM(t.amount), 0) AS amount
       FROM transactions t LEFT JOIN categories c ON c.id = t.category_id
       WHERE t.user_id = ? AND t.type = 'expense'
         AND t.transaction_date >= ? AND t.transaction_date < ?
       GROUP BY t.category_id, c.name, c.color ORDER BY amount DESC`,
      [userId, range.start, range.end],
    ),
    pool.query(
      `SELECT b.category_id, b.monthly_limit, c.name AS category_name,
              COALESCE(SUM(t.amount), 0) AS spent
       FROM budgets b JOIN categories c ON c.id = b.category_id
       LEFT JOIN transactions t ON t.category_id = b.category_id AND t.user_id = b.user_id
         AND t.type = 'expense' AND t.transaction_date >= ? AND t.transaction_date < ?
       WHERE b.user_id = ?
       GROUP BY b.id, b.category_id, b.monthly_limit, c.name ORDER BY c.name ASC`,
      [range.start, range.end, userId],
    ),
    pool.query('SELECT * FROM goals WHERE user_id = ? ORDER BY target_date ASC', [userId]),
    pool.query(
      `SELECT w.name, w.type,
         w.opening_balance
           + COALESCE(SUM(CASE WHEN t.type = 'income' THEN t.amount END), 0)
           - COALESCE(SUM(CASE WHEN t.type = 'expense' THEN t.amount END), 0) AS balance
       FROM wallets w LEFT JOIN transactions t ON t.wallet_id = w.id
       WHERE w.user_id = ? GROUP BY w.id ORDER BY w.is_default DESC, w.created_at ASC`,
      [userId],
    ),
    pool.query(
      `SELECT name, amount, frequency, next_due_date FROM recurring_expenses
       WHERE user_id = ? AND is_active = 1 ORDER BY next_due_date ASC LIMIT 6`,
      [userId],
    ),
    pool.query(
      `SELECT note, SUM(amount) AS amount, COUNT(*) AS count FROM transactions
       WHERE user_id = ? AND type = 'expense' AND note IS NOT NULL AND note <> ''
         AND transaction_date >= ? AND transaction_date < ?
       GROUP BY note ORDER BY amount DESC LIMIT 5`,
      [userId, range.start, range.end],
    ),
    pool.query(
      `SELECT DATE_FORMAT(transaction_date, '%Y-%m-%d') AS day, SUM(amount) AS amount
       FROM transactions WHERE user_id = ? AND type = 'expense'
         AND transaction_date >= DATE_SUB(CURDATE(), INTERVAL 120 DAY)
       GROUP BY day`,
      [userId],
    ),
  ]);

  const spent = round2(num(monthTotals[0].expense));
  const income = round2(num(monthTotals[0].income));
  const budgets = budgetRows.map((row) => ({
    category_name: row.category_name,
    ...budgetStatus(row.spent, row.monthly_limit),
  }));
  const totalBudget = round2(budgets.reduce((s, b) => s + b.limit, 0));
  const budgetSpent = round2(budgets.reduce((s, b) => s + b.spent, 0));
  const spendByDay = Object.fromEntries(spendDays.map((r) => [r.day, num(r.amount)]));

  return {
    month,
    month_label: `${MONTH_NAMES[now.getMonth()]} ${year}`,
    spent_this_month: spent,
    spent_this_year: round2(num(yearTotals[0].expense)),
    income_this_month: income,
    savings: round2(income - spent),
    savings_rate_percent: savingsRate(income, spent),
    total_budget: totalBudget,
    budget_left: round2(totalBudget - budgetSpent),
    category_breakdown: buildCategoryBreakdown(breakdownRows),
    budgets,
    goals: goalRows.map((g) => {
      const e = enrichGoal(g, now);
      return {
        title: e.title, current_amount: e.current_amount, target_amount: e.target_amount,
        progress_percent: e.progress_percent, status: e.status,
        required_monthly_saving: e.required_monthly_saving,
        target_date: dateOnly(e.target_date),
      };
    }),
    wallets: walletRows.map((w) => ({ name: w.name, type: w.type, balance: round2(num(w.balance)) })),
    upcoming_recurring: recurringRows.map((r) => ({
      name: r.name, amount: num(r.amount), frequency: r.frequency,
      next_due_date: dateOnly(r.next_due_date),
    })),
    top_notes: topNotes.map((r) => ({ note: r.note, amount: round2(num(r.amount)), count: Number(r.count) })),
    no_spend_streak: currentStreak(spendByDay, now),
  };
}

async function resolveCategoryId(userId, categoryName) {
  if (!categoryName) return null;
  const [rows] = await pool.query(
    `SELECT id FROM categories WHERE name = ? AND (is_default = 1 OR user_id = ?)
     ORDER BY is_default DESC LIMIT 1`,
    [categoryName, userId],
  );
  return rows.length ? rows[0].id : null;
}

async function enrichQuickAdd(userId, parsed) {
  if (!parsed) return null;
  // Phase 3: the user's own history beats keyword guessing.
  const learned = suggestCategoryFromHistory(
    parsed.note, await categoryHistory(userId, parsed.type),
  );
  if (learned) {
    return {
      ...parsed, category_id: learned.category_id, category_name: learned.category_name,
      category_source: 'history', category_confidence: learned.confidence,
    };
  }
  return {
    ...parsed,
    category_id: await resolveCategoryId(userId, parsed.category_name),
    category_source: 'keyword',
  };
}

/** POST /api/ai/parse-quick-add { text } -> { quick_add | null } */
async function parseQuickAddEndpoint(req, res) {
  const parsed = parseQuickAdd(req.body.text);
  res.json({ quick_add: await enrichQuickAdd(req.user.id, parsed) });
}

const SYSTEM_PROMPT = `You are a friendly personal money assistant inside an Indian finance tracker app.
Answer ONLY from the JSON summary of the user's real finances provided below. Never invent or estimate numbers that are not in the summary; if something isn't there, say you don't have that data.
Use Indian Rupee formatting like ₹12,500. Be concise (2-5 short sentences, or a short bullet list when comparing categories/budgets/goals). Be warm and practical, suggest one concrete next action when useful. Do not give investment advice or recommend specific financial products.`;

async function askGemini(question, summary, history) {
  const apiKey = process.env.GEMINI_API_KEY;
  const model = process.env.GEMINI_MODEL || 'gemini-2.0-flash';
  const contents = [];
  for (const turn of (history || []).slice(-8)) {
    if (!turn || typeof turn.text !== 'string' || !turn.text.trim()) continue;
    contents.push({
      role: turn.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: turn.text.slice(0, 2000) }],
    });
  }
  contents.push({
    role: 'user',
    parts: [{
      text: `User finance summary (JSON):\n${JSON.stringify(summary)}\n\nQuestion: ${question}`,
    }],
  });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
          contents,
          generationConfig: { temperature: 0.4, maxOutputTokens: 600 },
        }),
      },
    );
    if (!response.ok) throw new Error(`Gemini API responded ${response.status}`);
    const data = await response.json();
    const text = data?.candidates?.[0]?.content?.parts
      ?.map((p) => p.text || '').join('').trim();
    if (!text) throw new Error('Gemini returned an empty response');
    return text;
  } finally {
    clearTimeout(timeout);
  }
}

/** POST /api/ai/chat { message, history? } */
async function chat(req, res) {
  const message = String(req.body.message || '').trim();
  if (!message) throw new ApiError(400, 'message is required');
  if (message.length > 2000) throw new ApiError(400, 'message is too long');

  await materializeDue(req.user.id);

  // Quick-add intent: "250 swiggy" -> confirmation card, not a chat answer.
  const parsed = parseQuickAdd(message);
  if (parsed) {
    const quickAdd = await enrichQuickAdd(req.user.id, parsed);
    return res.json({
      mode: 'quick_add',
      reply: `Looks like an ${quickAdd.type} of ${formatINR(quickAdd.amount)} — ${quickAdd.note} (${quickAdd.category_name}). Add it?`,
      quick_add: quickAdd,
    });
  }

  const summary = await buildAssistantSummary(req.user.id);

  if (process.env.GEMINI_API_KEY) {
    try {
      const reply = await askGemini(message, summary, req.body.history);
      return res.json({ mode: 'gemini', reply });
    } catch (err) {
      console.warn('[ai] Gemini call failed, using fallback:', err.message);
      return res.json({
        mode: 'fallback',
        reply: `${fallbackAnswer(message, summary)}\n\n_(AI service unreachable just now, so I answered from your data directly.)_`,
      });
    }
  }

  return res.json({ mode: 'fallback', reply: fallbackAnswer(message, summary) });
}


// ---- Phase 3: AI layer ---------------------------------------------------

async function userCategories(userId) {
  const [rows] = await pool.query(
    `SELECT id, name, type, color, icon FROM categories
     WHERE is_default = 1 OR user_id = ? ORDER BY is_default DESC, name ASC`,
    [userId],
  );
  return rows;
}

async function categoryHistory(userId, type) {
  const [rows] = await pool.query(
    `SELECT t.note, t.category_id, c.name AS category_name, COUNT(*) AS count
     FROM transactions t JOIN categories c ON c.id = t.category_id
     WHERE t.user_id = ? AND t.type = ? AND t.note IS NOT NULL AND t.note <> ''
     GROUP BY t.note, t.category_id, c.name
     ORDER BY count DESC, MAX(t.transaction_date) DESC LIMIT 300`,
    [userId, type],
  );
  return rows;
}

/**
 * Best category suggestion for a note: learned history > keyword rules >
 * Gemini (only when the first two are unsure and a key is configured).
 */
async function suggestCategory(userId, note, type = 'expense') {
  const categories = await userCategories(userId);
  const usable = categories.filter((c) => !c.type || c.type === type || c.type === 'both');
  const byName = new Map(usable.map((c) => [c.name.toLowerCase(), c]));

  const learned = suggestCategoryFromHistory(note, await categoryHistory(userId, type));
  if (learned && usable.some((c) => c.id === learned.category_id)) return learned;

  const keyword = keywordSuggestion(note, type);
  if (keyword && byName.has(keyword.category_name.toLowerCase())) {
    const cat = byName.get(keyword.category_name.toLowerCase());
    return { ...keyword, category_id: cat.id, category_name: cat.name };
  }

  if (hasGeminiKey() && usable.length) {
    try {
      const text = await geminiGenerate({
        system: 'You classify personal-finance transactions into exactly one category. Reply with ONLY the category name from the list, nothing else.',
        parts: [{
          text: `Categories: ${usable.map((c) => c.name).join(', ')}\nTransaction (${type}): "${String(note).slice(0, 200)}"\nCategory:`,
        }],
        temperature: 0, maxOutputTokens: 30, timeoutMs: 10000,
      });
      const cat = byName.get(text.trim().toLowerCase());
      if (cat) {
        return { category_id: cat.id, category_name: cat.name, confidence: 0.8, source: 'gemini' };
      }
    } catch (err) {
      console.warn('[ai] Gemini categorisation failed:', err.message);
    }
  }
  return null;
}

/** POST /api/ai/suggest-category { note, type? } */
async function suggestCategoryEndpoint(req, res) {
  const note = String(req.body.note || '').trim();
  if (!note) throw new ApiError(400, 'note is required');
  const type = req.body.type === 'income' ? 'income' : 'expense';
  res.json({ suggestion: await suggestCategory(req.user.id, note, type) });
}

const RECEIPT_PROMPT = `Extract this Indian receipt/bill into strict JSON only, no markdown:
{"amount": <total paid as number in INR>, "date": "YYYY-MM-DD" or null, "merchant": "<store/merchant name>" or null, "category": "<one of: Food & Dining, Groceries, Transport, Shopping, Bills & Utilities, Rent, Entertainment, Health, Education, Travel, Other>", "note": "<short note>", "confidence": "high"|"medium"|"low"}
Use the grand total actually paid. If a field is unreadable use null and lower the confidence.`;

/** POST /api/ai/receipt-scan { image_base64, mime_type } — image is never stored. */
async function receiptScan(req, res) {
  const check = validateReceiptImage(req.body.image_base64, req.body.mime_type);
  if (!check.ok) throw new ApiError(400, check.error);

  if (!hasGeminiKey()) {
    return res.json({
      mode: 'no_key',
      extracted: null,
      message: 'Receipt scanning needs a free GEMINI_API_KEY in backend/.env (Google AI Studio). You can still enter this expense manually below.',
    });
  }
  let extracted = null;
  try {
    const text = await geminiGenerate({
      parts: [
        { inlineData: { mimeType: check.mimeType, data: check.base64 } },
        { text: RECEIPT_PROMPT },
      ],
      temperature: 0, maxOutputTokens: 300, timeoutMs: 30000,
    });
    extracted = parseReceiptExtraction(text);
  } catch (err) {
    console.warn('[ai] Receipt scan failed:', err.message);
    return res.json({
      mode: 'error', extracted: null,
      message: 'The AI service could not read that receipt just now. Enter the expense manually below.',
    });
  }
  if (!extracted || !extracted.amount) {
    return res.json({
      mode: 'unreadable', extracted,
      message: 'Could not read a total from that image. Try a clearer photo, or enter it manually.',
    });
  }
  // Resolve / improve the category with the user's own history.
  const note = extracted.note || extracted.merchant || 'Receipt expense';
  const suggestion = await suggestCategory(req.user.id, `${extracted.merchant || ''} ${note}`, 'expense');
  const categoryId = suggestion?.category_id
    ?? await resolveCategoryId(req.user.id, extracted.category_name);
  return res.json({
    mode: 'gemini',
    extracted: {
      ...extracted,
      note,
      category_id: categoryId,
      category_name: suggestion?.category_name || extracted.category_name || 'Other',
      category_source: suggestion?.source || 'receipt',
      transaction_date: extracted.date || dateOnly(new Date()),
      type: 'expense',
    },
  });
}

/** POST /api/ai/affordability { amount, item_name? } */
async function affordabilityEndpoint(req, res) {
  const amount = num(req.body.amount);
  if (!(amount > 0)) throw new ApiError(400, 'amount must be greater than 0');
  await materializeDue(req.user.id);
  const summary = await buildAssistantSummary(req.user.id);
  const walletTotal = summary.wallets.reduce((s, w) => s + w.balance, 0);
  const result = affordability({
    amount,
    itemName: req.body.item_name ? String(req.body.item_name).slice(0, 80) : null,
    savings: summary.savings, budgetLeft: summary.budget_left,
    walletTotal, income: summary.income_this_month, spent: summary.spent_this_month,
    goals: summary.goals,
  });
  let advice = null;
  if (hasGeminiKey()) {
    try {
      advice = await geminiGenerate({
        system: 'You are a friendly money coach. Given the deterministic affordability analysis JSON, write 2 short practical sentences. Use only its numbers, INR formatting, no investment advice.',
        parts: [{ text: JSON.stringify(result) }],
        temperature: 0.4, maxOutputTokens: 180, timeoutMs: 12000,
      });
    } catch (err) {
      console.warn('[ai] Affordability phrasing failed:', err.message);
    }
  }
  res.json({ affordability: result, advice, mode: advice ? 'gemini' : 'deterministic' });
}

async function monthAggregates(userId, monthKey) {
  const range = monthRange(monthKey);
  const parsed = parseMonth(monthKey);
  const prevDate = new Date(Date.UTC(parsed.year, parsed.month - 2, 1));
  const prevKey = `${prevDate.getUTCFullYear()}-${String(prevDate.getUTCMonth() + 1).padStart(2, '0')}`;
  const prevRange = monthRange(prevKey);
  const [[totals], [prevTotals], [breakdown], [prevBreakdown], [budgets], [goals], [spendDays]] = await Promise.all([
    pool.query(
      `SELECT COALESCE(SUM(CASE WHEN type='expense' THEN amount END),0) AS spent,
              COALESCE(SUM(CASE WHEN type='income' THEN amount END),0) AS income
       FROM transactions WHERE user_id=? AND transaction_date>=? AND transaction_date<?`,
      [userId, range.start, range.end],
    ),
    pool.query(
      `SELECT COALESCE(SUM(CASE WHEN type='expense' THEN amount END),0) AS spent,
              COALESCE(SUM(CASE WHEN type='income' THEN amount END),0) AS income
       FROM transactions WHERE user_id=? AND transaction_date>=? AND transaction_date<?`,
      [userId, prevRange.start, prevRange.end],
    ),
    pool.query(
      `SELECT COALESCE(c.name,'Uncategorized') AS category, t.category_id, c.color, COALESCE(SUM(t.amount),0) AS amount
       FROM transactions t LEFT JOIN categories c ON c.id=t.category_id
       WHERE t.user_id=? AND t.type='expense' AND t.transaction_date>=? AND t.transaction_date<?
       GROUP BY t.category_id, c.name, c.color ORDER BY amount DESC`,
      [userId, range.start, range.end],
    ),
    pool.query(
      `SELECT COALESCE(c.name,'Uncategorized') AS category, COALESCE(SUM(t.amount),0) AS amount
       FROM transactions t LEFT JOIN categories c ON c.id=t.category_id
       WHERE t.user_id=? AND t.type='expense' AND t.transaction_date>=? AND t.transaction_date<?
       GROUP BY t.category_id, c.name`,
      [userId, prevRange.start, prevRange.end],
    ),
    pool.query(
      `SELECT b.category_id, b.monthly_limit, c.name AS category_name, COALESCE(SUM(t.amount),0) AS spent
       FROM budgets b JOIN categories c ON c.id=b.category_id
       LEFT JOIN transactions t ON t.category_id=b.category_id AND t.user_id=b.user_id
         AND t.type='expense' AND t.transaction_date>=? AND t.transaction_date<?
       WHERE b.user_id=? GROUP BY b.id, b.category_id, b.monthly_limit, c.name`,
      [range.start, range.end, userId],
    ),
    pool.query('SELECT * FROM goals WHERE user_id=? ORDER BY target_date ASC', [userId]),
    pool.query(
      `SELECT DATE_FORMAT(transaction_date,'%Y-%m-%d') AS day, SUM(amount) AS amount
       FROM transactions WHERE user_id=? AND type='expense' AND transaction_date>=? AND transaction_date<?
       GROUP BY day`,
      [userId, range.start, range.end],
    ),
  ]);

  const topCategories = buildCategoryBreakdown(breakdown);
  const prevByCat = new Map(prevBreakdown.map((r) => [r.category, num(r.amount)]));
  let biggestChange = null;
  for (const c of topCategories) {
    const delta = round2(c.amount - (prevByCat.get(c.category) || 0));
    if (!biggestChange || Math.abs(delta) > Math.abs(biggestChange.delta)) {
      biggestChange = { category: c.category, delta, current: c.amount, previous: round2(prevByCat.get(c.category) || 0) };
    }
  }
  if (biggestChange && Math.abs(biggestChange.delta) < 500) biggestChange = null;

  const daysInMonth = new Date(parsed.year, parsed.month, 0).getDate();
  const isCurrent = monthKey === currentMonthKey();
  const elapsedDays = isCurrent ? new Date().getDate() : daysInMonth;
  const spendByDay = Object.fromEntries(spendDays.map((r) => [r.day, num(r.amount)]));

  return {
    month: monthKey,
    month_label: `${MONTH_NAMES[parsed.month - 1]} ${parsed.year}`,
    income: round2(num(totals[0].income)),
    spent: round2(num(totals[0].spent)),
    prev_spent: round2(num(prevTotals[0].spent)),
    prev_income: round2(num(prevTotals[0].income)),
    top_categories: topCategories,
    biggest_change: biggestChange,
    budgets: budgets.map((b) => ({ category_name: b.category_name, ...budgetStatus(b.spent, b.monthly_limit) })),
    goals: goals.map((g) => {
      const e = enrichGoal(g);
      return { title: e.title, current_amount: e.current_amount, target_amount: e.target_amount, progress_percent: e.progress_percent, status: e.status };
    }),
    no_spend_days: Math.max(0, elapsedDays - spendDays.length),
    no_spend_streak: isCurrent ? currentStreak(spendByDay, new Date()) : 0,
  };
}

/** GET /api/ai/money-story?month=YYYY-MM */
async function moneyStory(req, res) {
  const month = req.query.month || currentMonthKey();
  if (!parseMonth(month)) throw new ApiError(400, 'month must be YYYY-MM');
  const aggregates = await monthAggregates(req.user.id, month);
  const story = moneyStoryNarrative(aggregates);
  let mode = 'deterministic';
  if (hasGeminiKey() && (aggregates.income || aggregates.spent)) {
    try {
      const text = await geminiGenerate({
        system: 'Rewrite this monthly money story as a warm, polished 3-4 sentence narrative. Use ONLY the numbers given, INR formatting, no invented facts, no investment advice. First line is a short headline, then a blank line, then the story.',
        parts: [{ text: `Aggregates JSON:\n${JSON.stringify(aggregates)}\n\nDraft:\n${story.headline}\n\n${story.paragraphs.join(' ')}` }],
        temperature: 0.5, maxOutputTokens: 350, timeoutMs: 15000,
      });
      const [headline, ...rest] = text.split(/\n\s*\n/);
      if (headline && rest.length) {
        story.headline = headline.replace(/^#+\s*/, '').trim();
        story.paragraphs = rest.map((p) => p.trim()).filter(Boolean);
        mode = 'gemini';
      }
    } catch (err) {
      console.warn('[ai] Money story phrasing failed:', err.message);
    }
  }
  res.json({ story: { ...story, ...aggregates }, mode });
}

async function computeAnomalies(userId, now = new Date()) {
  const month = currentMonthKey(now);
  const range = monthRange(month);
  const [[txs], [catMonthly], [budgetRows], [dismissed]] = await Promise.all([
    pool.query(
      `SELECT t.id, t.amount, t.note, t.category_id, c.name AS category_name,
              DATE_FORMAT(t.transaction_date,'%Y-%m-%d') AS transaction_date
       FROM transactions t LEFT JOIN categories c ON c.id=t.category_id
       WHERE t.user_id=? AND t.type='expense'
         AND t.transaction_date >= DATE_SUB(CURDATE(), INTERVAL 120 DAY)
       ORDER BY t.transaction_date DESC LIMIT 500`,
      [userId],
    ),
    pool.query(
      `SELECT t.category_id, COALESCE(c.name,'Uncategorized') AS category_name,
              DATE_FORMAT(t.transaction_date,'%Y-%m') AS month, SUM(t.amount) AS amount
       FROM transactions t LEFT JOIN categories c ON c.id=t.category_id
       WHERE t.user_id=? AND t.type='expense'
         AND t.transaction_date >= DATE_SUB(CURDATE(), INTERVAL 150 DAY)
       GROUP BY t.category_id, c.name, month`,
      [userId],
    ),
    pool.query(
      `SELECT b.category_id, b.monthly_limit AS \`limit\`, c.name AS category_name, COALESCE(SUM(t.amount),0) AS spent
       FROM budgets b JOIN categories c ON c.id=b.category_id
       LEFT JOIN transactions t ON t.category_id=b.category_id AND t.user_id=b.user_id
         AND t.type='expense' AND t.transaction_date>=? AND t.transaction_date<?
       WHERE b.user_id=? GROUP BY b.id, b.category_id, b.monthly_limit, c.name`,
      [range.start, range.end, userId],
    ),
    pool.query('SELECT anomaly_key FROM anomaly_dismissals WHERE user_id=?', [userId]),
  ]);
  const dismissedKeys = new Set(dismissed.map((r) => r.anomaly_key));
  return detectAnomalies(txs, catMonthly, budgetRows, { now, currentMonth: month })
    .filter((a) => !dismissedKeys.has(a.key));
}

/** GET /api/ai/anomalies */
async function anomalies(req, res) {
  res.json({ anomalies: await computeAnomalies(req.user.id) });
}

/** POST /api/ai/anomalies/dismiss { key } */
async function dismissAnomaly(req, res) {
  const key = String(req.body.key || '').trim();
  if (!key || key.length > 191) throw new ApiError(400, 'key is required');
  await pool.query(
    'INSERT IGNORE INTO anomaly_dismissals (user_id, anomaly_key) VALUES (?, ?)',
    [req.user.id, key],
  );
  res.json({ dismissed: key });
}

/** GET /api/ai/challenges */
async function challenges(req, res) {
  const summary = await buildAssistantSummary(req.user.id);
  const month = currentMonthKey();
  const aggregates = await monthAggregates(req.user.id, month);
  const [[counts]] = await Promise.all([
    pool.query(
      `SELECT (SELECT COUNT(*) FROM transactions WHERE user_id=?) AS tx_count,
              (SELECT COUNT(*) FROM wallets WHERE user_id=?) AS wallet_count,
              (SELECT COUNT(*) FROM recurring_expenses WHERE user_id=? AND is_active=1) AS recurring_count,
              (SELECT COUNT(*) FROM splits WHERE user_id=?) AS split_count`,
      [req.user.id, req.user.id, req.user.id, req.user.id],
    ),
  ]);
  const result = challengesAndBadges({
    savings: summary.savings, income: summary.income_this_month,
    noSpendStreak: summary.no_spend_streak,
    noSpendDaysThisMonth: aggregates.no_spend_days,
    budgets: summary.budgets, goals: summary.goals,
    transactionCount: Number(counts[0].tx_count),
    walletCount: Number(counts[0].wallet_count),
    hasRecurring: Number(counts[0].recurring_count) > 0,
    hasSplit: Number(counts[0].split_count) > 0,
  });
  res.json(result);
}

function exportFilters(req) {
  const where = ['t.user_id = ?'];
  const params = [req.user.id];
  const { search, category_id: categoryId, type, month, payment_method: paymentMethod, wallet_id: walletId } = req.query;
  if (search) { where.push('t.note LIKE ?'); params.push(`%${search}%`); }
  if (categoryId) { where.push('t.category_id = ?'); params.push(Number(categoryId)); }
  if (type === 'income' || type === 'expense') { where.push('t.type = ?'); params.push(type); }
  if (paymentMethod) {
    where.push("LOWER(REPLACE(t.payment_method, ' ', '_')) = ?");
    params.push(String(paymentMethod).toLowerCase().replace(/ /g, '_'));
  }
  if (walletId) { where.push('t.wallet_id = ?'); params.push(Number(walletId)); }
  if (month) {
    if (!parseMonth(month)) throw new ApiError(400, 'month must be YYYY-MM');
    const range = monthRange(month);
    where.push('t.transaction_date >= ? AND t.transaction_date < ?');
    params.push(range.start, range.end);
  }
  return { whereSql: where.join(' AND '), params };
}

/** GET /api/ai/export/transactions.csv — same filters as the transactions list. */
async function exportCsv(req, res) {
  const { whereSql, params } = exportFilters(req);
  const [rows] = await pool.query(
    `SELECT t.*, c.name AS category_name, w.name AS wallet_name
     FROM transactions t
     LEFT JOIN categories c ON c.id=t.category_id
     LEFT JOIN wallets w ON w.id=t.wallet_id
     WHERE ${whereSql} ORDER BY t.transaction_date DESC, t.id DESC LIMIT 10000`,
    params,
  );
  const suffix = req.query.month ? `-${req.query.month}` : '';
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="transactions${suffix}.csv"`);
  res.send(`\ufeff${transactionsToCsv(rows)}`);
}

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

/** GET /api/ai/export/monthly-report?month=YYYY-MM — print-friendly HTML (Save as PDF). */
async function exportMonthlyReport(req, res) {
  const month = req.query.month || currentMonthKey();
  if (!parseMonth(month)) throw new ApiError(400, 'month must be YYYY-MM');
  const a = await monthAggregates(req.user.id, month);
  const story = moneyStoryNarrative(a);
  const range = monthRange(month);
  const [rows] = await pool.query(
    `SELECT t.*, c.name AS category_name FROM transactions t
     LEFT JOIN categories c ON c.id=t.category_id
     WHERE t.user_id=? AND t.transaction_date>=? AND t.transaction_date<?
     ORDER BY t.transaction_date ASC, t.id ASC LIMIT 2000`,
    [req.user.id, range.start, range.end],
  );
  const inr = (v) => formatINR(v);
  const catRows = a.top_categories.map((c) => `<tr><td>${escapeHtml(c.category)}</td><td class="r">${inr(c.amount)}</td><td class="r">${Math.round(c.percent)}%</td></tr>`).join('');
  const budgetRows = a.budgets.map((b) => `<tr><td>${escapeHtml(b.category_name)}</td><td class="r">${inr(b.spent)}</td><td class="r">${inr(b.limit)}</td><td>${escapeHtml(b.state)}</td></tr>`).join('');
  const txRows = rows.map((t) => `<tr><td>${escapeHtml(dateOnly(t.transaction_date))}</td><td>${escapeHtml(t.category_name || 'Uncategorized')}</td><td>${escapeHtml(t.note || '')}</td><td class="r ${t.type === 'income' ? 'pos' : ''}">${t.type === 'income' ? '+' : '−'}${inr(t.amount)}</td></tr>`).join('');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(`<!doctype html><html lang="en"><head><meta charset="utf-8">
<title>Money report — ${escapeHtml(a.month_label)}</title>
<style>
body{font-family:Inter,-apple-system,'Segoe UI',Arial,sans-serif;color:#0d2137;max-width:820px;margin:40px auto;padding:0 24px;line-height:1.55}
h1{color:#0d47a1;margin-bottom:4px}h2{color:#0d47a1;margin-top:32px;border-bottom:2px solid #e3f2fd;padding-bottom:6px}
.cards{display:flex;gap:12px;flex-wrap:wrap;margin:20px 0}.card{flex:1;min-width:150px;background:#f2f9fe;border:1px solid #c7e0f5;border-radius:14px;padding:16px}
.card b{display:block;font-size:22px}.card span{color:#546e85;font-size:13px}
table{width:100%;border-collapse:collapse;font-size:14px}td,th{padding:8px 10px;border-bottom:1px solid #e3f2fd;text-align:left}
.r{text-align:right}.pos{color:#15803d}.story{background:#e3f2fd;border-radius:14px;padding:18px}
@media print{body{margin:0}.noprint{display:none}}
</style></head><body>
<p class="noprint"><button onclick="window.print()" style="background:#2196f3;color:#fff;border:0;border-radius:10px;padding:10px 18px;font-weight:600;cursor:pointer">Print / Save as PDF</button></p>
<h1>Money report — ${escapeHtml(a.month_label)}</h1>
<p>Generated by AI Finance Tracker</p>
<div class="cards">
<div class="card"><span>Income</span><b>${inr(a.income)}</b></div>
<div class="card"><span>Spent</span><b>${inr(a.spent)}</b></div>
<div class="card"><span>Saved</span><b>${inr(a.income - a.spent)}</b></div>
<div class="card"><span>No-spend days</span><b>${a.no_spend_days}</b></div>
</div>
<div class="story"><strong>${escapeHtml(story.headline)}</strong>${story.paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join('')}</div>
<h2>Spending by category</h2><table><tr><th>Category</th><th class="r">Amount</th><th class="r">Share</th></tr>${catRows || '<tr><td colspan="3">No spending recorded.</td></tr>'}</table>
${a.budgets.length ? `<h2>Budgets</h2><table><tr><th>Category</th><th class="r">Spent</th><th class="r">Limit</th><th>State</th></tr>${budgetRows}</table>` : ''}
<h2>Transactions</h2><table><tr><th>Date</th><th>Category</th><th>Note</th><th class="r">Amount</th></tr>${txRows || '<tr><td colspan="4">No transactions.</td></tr>'}</table>
</body></html>`);
}

/** GET /api/ai/export/monthly-report.pdf?month=YYYY-MM — real PDF download. */
async function exportMonthlyPdf(req, res) {
  const month = req.query.month || currentMonthKey();
  if (!parseMonth(month)) throw new ApiError(400, 'month must be YYYY-MM');
  const a = await monthAggregates(req.user.id, month);
  const story = moneyStoryNarrative(a);
  const range = monthRange(month);
  const [[userRows], [rows]] = await Promise.all([
    pool.query('SELECT name FROM users WHERE id = ?', [req.user.id]),
    pool.query(
      `SELECT t.*, c.name AS category_name FROM transactions t
       LEFT JOIN categories c ON c.id=t.category_id
       WHERE t.user_id=? AND t.transaction_date>=? AND t.transaction_date<?
       ORDER BY t.transaction_date ASC, t.id ASC LIMIT 2000`,
      [req.user.id, range.start, range.end],
    ),
  ]);
  const pdf = await generateMonthlyPdf({
    ...a,
    story,
    user_name: userRows.length ? userRows[0].name : null,
    transactions: rows.map((r) => ({ ...r, transaction_date: dateOnly(r.transaction_date) })),
  });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="money-report-${month}.pdf"`);
  res.setHeader('Content-Length', String(pdf.length));
  res.send(pdf);
}

module.exports = {
  chat, parseQuickAddEndpoint, buildAssistantSummary,
  suggestCategoryEndpoint, receiptScan, affordabilityEndpoint, moneyStory,
  anomalies, dismissAnomaly, challenges, exportCsv, exportMonthlyReport, exportMonthlyPdf,
};
