'use strict';

/**
 * Phase 4: CSV import — preview (parse + duplicate flags + category
 * suggestions) then confirm (insert selected rows in one DB transaction).
 */

const { pool } = require('../config/db');
const { ApiError } = require('../utils/errors');
const { num, dateOnly } = require('../utils/finance');
const {
  parseImportCsv, duplicateKey, SAMPLE_CSV, MAX_IMPORT_ROWS,
} = require('../utils/csvImport');
const { suggestCategoryFromHistory, keywordSuggestion } = require('../utils/insights');
const { defaultWalletId } = require('./walletsController');

async function userCategories(userId) {
  const [rows] = await pool.query(
    `SELECT id, name, type FROM categories
     WHERE is_default = 1 OR user_id = ? ORDER BY is_default DESC, name ASC`,
    [userId],
  );
  return rows;
}

async function categoryHistory(userId) {
  const [rows] = await pool.query(
    `SELECT t.note, t.type, t.category_id, c.name AS category_name, COUNT(*) AS count
     FROM transactions t JOIN categories c ON c.id = t.category_id
     WHERE t.user_id = ? AND t.note IS NOT NULL AND t.note <> ''
     GROUP BY t.note, t.type, t.category_id, c.name
     ORDER BY count DESC LIMIT 600`,
    [userId],
  );
  return rows;
}

function suggestForRow(row, categories, history) {
  const usable = categories.filter((c) => !c.type || c.type === row.type || c.type === 'both');
  // 1. Category named in the CSV itself.
  if (row.category_name) {
    const match = usable.find((c) => c.name.toLowerCase() === row.category_name.toLowerCase());
    if (match) return { category_id: match.id, category_name: match.name, source: 'csv' };
  }
  // 2. Learned from the user's own history.
  const learned = suggestCategoryFromHistory(
    row.note || '', history.filter((h) => h.type === row.type),
  );
  if (learned && usable.some((c) => c.id === learned.category_id)) {
    return { category_id: learned.category_id, category_name: learned.category_name, source: 'history' };
  }
  // 3. Keyword rules.
  const keyword = keywordSuggestion(row.note || '', row.type);
  if (keyword) {
    const match = usable.find((c) => c.name.toLowerCase() === keyword.category_name.toLowerCase());
    if (match) return { category_id: match.id, category_name: match.name, source: 'keyword' };
  }
  return { category_id: null, category_name: null, source: null };
}

/** POST /api/transactions/import  { csv_text } or { csv_base64 } — preview only. */
async function importPreview(req, res) {
  let text = req.body.csv_text;
  if (!text && req.body.csv_base64) {
    text = Buffer.from(String(req.body.csv_base64), 'base64').toString('utf8');
  }
  if (!text || !String(text).trim()) throw new ApiError(400, 'csv_text is required');

  const { rows, errors, total_rows: totalRows } = parseImportCsv(String(text));
  if (!rows.length && errors.length) {
    return res.json({ rows: [], errors, total_rows: totalRows, duplicate_count: 0 });
  }

  const [categories, history] = await Promise.all([
    userCategories(req.user.id),
    categoryHistory(req.user.id),
  ]);

  // Existing transactions in the imported date range, for duplicate flags.
  let existingKeys = new Set();
  if (rows.length) {
    const dates = rows.map((r) => r.transaction_date).sort();
    const [existing] = await pool.query(
      `SELECT transaction_date, type, amount, note FROM transactions
       WHERE user_id = ? AND transaction_date >= ? AND transaction_date <= ?`,
      [req.user.id, dates[0], dates[dates.length - 1]],
    );
    existingKeys = new Set(existing.map((r) => duplicateKey({
      transaction_date: dateOnly(r.transaction_date),
      type: r.type, amount: num(r.amount), note: r.note,
    })));
  }

  const seenInFile = new Set();
  let duplicateCount = 0;
  const previewRows = rows.map((row) => {
    const key = duplicateKey(row);
    const isDuplicate = existingKeys.has(key) || seenInFile.has(key);
    seenInFile.add(key);
    if (isDuplicate) duplicateCount += 1;
    const suggestion = suggestForRow(row, categories, history);
    return {
      ...row,
      category_id: suggestion.category_id,
      suggested_category_name: suggestion.category_name,
      suggestion_source: suggestion.source,
      is_duplicate: isDuplicate,
    };
  });

  return res.json({
    rows: previewRows,
    errors,
    total_rows: totalRows,
    duplicate_count: duplicateCount,
  });
}

function validateImportRow(row, index) {
  const problems = [];
  if (!row || typeof row !== 'object') return [`Row ${index + 1}: not an object`];
  if (!['income', 'expense'].includes(row.type)) problems.push(`Row ${index + 1}: type must be income or expense`);
  if (!(Number(row.amount) > 0) || Number(row.amount) > 9999999999) problems.push(`Row ${index + 1}: amount must be greater than 0`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(row.transaction_date || ''))) problems.push(`Row ${index + 1}: transaction_date must be YYYY-MM-DD`);
  if (row.note && String(row.note).length > 255) problems.push(`Row ${index + 1}: note is too long`);
  return problems;
}

/**
 * POST /api/transactions/import/confirm
 * { rows: [...], skip_duplicates?: true } — inserts in one transaction.
 */
async function importConfirm(req, res) {
  const rows = req.body.rows;
  if (!Array.isArray(rows) || !rows.length) throw new ApiError(400, 'rows must be a non-empty array');
  if (rows.length > MAX_IMPORT_ROWS) throw new ApiError(400, `Import at most ${MAX_IMPORT_ROWS} rows at a time`);
  const skipDuplicates = req.body.skip_duplicates !== false;

  const problems = rows.flatMap((r, i) => validateImportRow(r, i));
  if (problems.length) {
    throw new ApiError(400, 'Some rows are invalid — nothing was imported.', problems.slice(0, 20));
  }

  const categories = await userCategories(req.user.id);
  const categoryIds = new Set(categories.map((c) => c.id));
  const [walletRows] = await pool.query('SELECT id FROM wallets WHERE user_id = ?', [req.user.id]);
  const walletIds = new Set(walletRows.map((w) => w.id));
  const fallbackWallet = await defaultWalletId(req.user.id);

  let existingKeys = new Set();
  if (skipDuplicates) {
    const dates = rows.map((r) => r.transaction_date).sort();
    const [existing] = await pool.query(
      `SELECT transaction_date, type, amount, note FROM transactions
       WHERE user_id = ? AND transaction_date >= ? AND transaction_date <= ?`,
      [req.user.id, dates[0], dates[dates.length - 1]],
    );
    existingKeys = new Set(existing.map((r) => duplicateKey({
      transaction_date: dateOnly(r.transaction_date),
      type: r.type, amount: num(r.amount), note: r.note,
    })));
  }

  const toInsert = [];
  let skippedDuplicates = 0;
  const seen = new Set();
  for (const row of rows) {
    const key = duplicateKey(row);
    if (skipDuplicates && (existingKeys.has(key) || seen.has(key))) {
      skippedDuplicates += 1;
      continue;
    }
    seen.add(key);
    toInsert.push({
      category_id: categoryIds.has(Number(row.category_id)) ? Number(row.category_id) : null,
      wallet_id: walletIds.has(Number(row.wallet_id)) ? Number(row.wallet_id) : fallbackWallet,
      type: row.type,
      amount: Math.round(Number(row.amount) * 100) / 100,
      note: row.note ? String(row.note).slice(0, 255) : null,
      transaction_date: row.transaction_date,
      payment_method: row.payment_method ? String(row.payment_method).slice(0, 50) : null,
    });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    for (const row of toInsert) {
      // eslint-disable-next-line no-await-in-loop
      await conn.query(
        `INSERT INTO transactions (user_id, category_id, wallet_id, type, amount, note, transaction_date, payment_method)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [req.user.id, row.category_id, row.wallet_id, row.type, row.amount,
          row.note, row.transaction_date, row.payment_method],
      );
    }
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }

  return res.status(201).json({
    inserted: toInsert.length,
    skipped_duplicates: skippedDuplicates,
    total_submitted: rows.length,
  });
}

/** GET /api/transactions/import/template — sample CSV download. */
function importTemplate(req, res) {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="finance-tracker-import-template.csv"');
  res.send(`\ufeff${SAMPLE_CSV}`);
}

module.exports = { importPreview, importConfirm, importTemplate };
