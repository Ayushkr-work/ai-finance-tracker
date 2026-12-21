'use strict';

/**
 * Phase 4 pure helpers: CSV import parsing for bank statements and this
 * app's own export format. No DB / no I/O — unit-tested in
 * tests/phase4.test.js.
 *
 * Handles: BOM, comma/semicolon/tab delimiters, quoted fields, Indian
 * date formats (DD/MM/YYYY, DD-MM-YYYY, DD-Mon-YYYY, YYYY-MM-DD),
 * amounts with ₹ / Rs. / commas / parentheses / Dr-Cr markers, and
 * separate Debit/Credit (or Withdrawal/Deposit) columns.
 */

const MAX_IMPORT_ROWS = 5000;
const MAX_CSV_CHARS = 2 * 1024 * 1024; // ~2 MB of text

/** Minimal RFC-4180-style CSV parser supporting quoted fields/newlines. */
function parseCsv(text, delimiter) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  const src = String(text || '').replace(/^\ufeff/, '');
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') { field += '"'; i += 1; } else inQuotes = false;
      } else field += ch;
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field); field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i += 1;
      row.push(field); field = '';
      rows.push(row); row = [];
    } else field += ch;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((c) => String(c).trim() !== ''));
}

function detectDelimiter(text) {
  const firstLine = String(text || '').replace(/^\ufeff/, '').split(/\r?\n/)[0] || '';
  const counts = [',', ';', '\t'].map((d) => [d, firstLine.split(d).length - 1]);
  counts.sort((a, b) => b[1] - a[1]);
  return counts[0][1] > 0 ? counts[0][0] : ',';
}

const MONTHS = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

function isoDate(y, m, d) {
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Parse a date cell into YYYY-MM-DD, or null. Indian day-first preferred. */
function parseImportDate(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;
  // Excel serial number (days since 1899-12-30)
  if (/^\d{5}(\.\d+)?$/.test(s)) {
    const serial = Math.floor(Number(s));
    if (serial > 36526 && serial < 73050) {
      const dt = new Date(Date.UTC(1899, 11, 30) + serial * 86400000);
      return isoDate(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
    }
  }
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/); // YYYY-MM-DD
  if (m) return isoDate(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[-/. ]([A-Za-z]{3,9})[-/. ,]+(\d{2,4})/); // 21-Dec-2026 / 21 Dec 2026
  if (m) {
    const mon = MONTHS[m[2].slice(0, 3).toLowerCase()];
    if (!mon) return null;
    const y = +m[3] < 100 ? 2000 + +m[3] : +m[3];
    return isoDate(y, mon, +m[1]);
  }
  m = s.match(/^([A-Za-z]{3,9})\.? (\d{1,2}),? (\d{4})/); // Dec 21, 2026
  if (m) {
    const mon = MONTHS[m[1].slice(0, 3).toLowerCase()];
    return mon ? isoDate(+m[3], mon, +m[2]) : null;
  }
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/); // DD/MM/YYYY (Indian)
  if (m) {
    let d = +m[1]; let mon = +m[2];
    const y = +m[3] < 100 ? 2000 + +m[3] : +m[3];
    if (d <= 12 && mon > 12) { const t = d; d = mon; mon = t; } // must be MM/DD
    return isoDate(y, mon, d);
  }
  return null;
}

/**
 * Parse an amount cell. Returns { amount (positive), sign } where sign is
 * -1 for debit-like markers (negative, parentheses, Dr), +1 for credit
 * markers (Cr), 0 when no marker. Null when unparseable/empty.
 */
function parseImportAmount(raw) {
  let s = String(raw ?? '').trim();
  if (!s || s === '-' || s === '--') return null;
  let sign = 0;
  if (/\(.*\)/.test(s)) { sign = -1; s = s.replace(/[()]/g, ''); }
  const marker = s.match(/\b(dr|cr)\b\.?$/i) || s.match(/^(dr|cr)\b\.?/i);
  if (marker) {
    sign = marker[1].toLowerCase() === 'dr' ? -1 : 1;
    s = s.replace(/\b(dr|cr)\b\.?/gi, '');
  }
  s = s.replace(/₹|rs\.?|inr/gi, '').replace(/,/g, '').trim();
  if (/^-/.test(s)) { sign = -1; s = s.slice(1); }
  if (/^\+/.test(s)) { if (!sign) sign = 1; s = s.slice(1); }
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const amount = Math.round(Number(s) * 100) / 100;
  if (!(amount > 0)) return null;
  return { amount, sign };
}

const COLUMN_ALIASES = {
  date: ['date', 'transaction date', 'txn date', 'value date', 'posting date', 'tran date'],
  note: ['note', 'narration', 'description', 'particulars', 'details', 'remarks', 'merchant', 'transaction details', 'transaction remarks'],
  amount: ['amount', 'amount (inr)', 'amount inr', 'transaction amount', 'txn amount', 'value'],
  debit: ['debit', 'withdrawal', 'withdrawal amount', 'withdrawals', 'dr', 'debit amount', 'paid out'],
  credit: ['credit', 'deposit', 'deposit amount', 'deposits', 'cr', 'credit amount', 'paid in'],
  type: ['type', 'transaction type', 'txn type', 'dr/cr', 'cr/dr', 'debit/credit'],
  category: ['category', 'category name'],
  payment: ['payment method', 'payment', 'mode', 'payment mode', 'method'],
  wallet: ['wallet', 'account', 'wallet name'],
};

function normalizeHeader(h) {
  return String(h || '').toLowerCase().replace(/[^a-z0-9/() ]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function detectColumns(headerRow) {
  const headers = headerRow.map(normalizeHeader);
  const columns = {};
  for (const [field, aliases] of Object.entries(COLUMN_ALIASES)) {
    const idx = headers.findIndex((h) => aliases.includes(h));
    if (idx >= 0) columns[field] = idx;
  }
  return columns;
}

function looksLikeHeader(row) {
  const cols = detectColumns(row);
  return cols.date !== undefined && (cols.amount !== undefined || cols.debit !== undefined || cols.credit !== undefined);
}

function normalizeType(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return null;
  if (['income', 'credit', 'cr', 'deposit', 'in', 'received'].includes(s)) return 'income';
  if (['expense', 'debit', 'dr', 'withdrawal', 'out', 'paid', 'spent'].includes(s)) return 'expense';
  return null;
}

function normalizePayment(raw) {
  const s = String(raw || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (!s) return null;
  const map = {
    cash: 'cash', upi: 'upi', card: 'card', credit_card: 'card', debit_card: 'card',
    bank_transfer: 'bank_transfer', neft: 'bank_transfer', imps: 'bank_transfer',
    rtgs: 'bank_transfer', net_banking: 'net_banking', netbanking: 'net_banking',
  };
  return map[s] || 'other';
}

/**
 * Parse CSV text into import rows.
 * Returns { rows, errors, columns, total_rows } where rows are
 * { row_number, transaction_date, type, amount, note, category_name,
 *   payment_method, wallet_name } and errors are { row_number, message }.
 * Bank statement preamble lines before the header row are skipped.
 */
function parseImportCsv(text) {
  const src = String(text || '');
  if (src.length > MAX_CSV_CHARS) {
    return { rows: [], errors: [{ row_number: 0, message: 'CSV is too large (max ~2 MB). Split it into smaller files.' }], columns: {}, total_rows: 0 };
  }
  const delimiter = detectDelimiter(src);
  const grid = parseCsv(src, delimiter);
  if (!grid.length) {
    return { rows: [], errors: [{ row_number: 0, message: 'The file is empty.' }], columns: {}, total_rows: 0 };
  }

  // Find the header row (bank statements often have preamble lines).
  let headerIdx = grid.findIndex((r) => looksLikeHeader(r));
  let columns;
  let dataStart;
  if (headerIdx >= 0) {
    columns = detectColumns(grid[headerIdx]);
    dataStart = headerIdx + 1;
  } else if (parseImportDate(grid[0][0])) {
    // No header: assume Date, Note, Amount positional layout.
    headerIdx = -1;
    columns = { date: 0, note: 1, amount: 2 };
    dataStart = 0;
  } else {
    return {
      rows: [],
      errors: [{ row_number: 1, message: 'Could not find a header row with Date and Amount (or Debit/Credit) columns. Download the sample template to see the expected format.' }],
      columns: {}, total_rows: 0,
    };
  }

  const rows = [];
  const errors = [];
  const dataRows = grid.slice(dataStart);
  if (dataRows.length > MAX_IMPORT_ROWS) {
    errors.push({ row_number: 0, message: `Too many rows (${dataRows.length}). Import at most ${MAX_IMPORT_ROWS} rows at a time.` });
    return { rows: [], errors, columns, total_rows: dataRows.length };
  }

  dataRows.forEach((cells, i) => {
    const rowNumber = dataStart + i + 1; // 1-based line in the parsed grid
    const cell = (field) => (columns[field] !== undefined ? String(cells[columns[field]] ?? '').trim() : '');
    const dateRaw = cell('date');
    const note = cell('note').replace(/\s+/g, ' ').slice(0, 255);
    // Skip footer/summary lines with no date and no amount.
    const hasAmount = cell('amount') || cell('debit') || cell('credit');
    if (!dateRaw && !hasAmount) return;

    const date = parseImportDate(dateRaw);
    if (!date) {
      errors.push({ row_number: rowNumber, message: `Unrecognised date "${dateRaw}" (use DD/MM/YYYY or YYYY-MM-DD).` });
      return;
    }

    let type = normalizeType(cell('type'));
    let parsed = null;
    const debit = parseImportAmount(cell('debit'));
    const credit = parseImportAmount(cell('credit'));
    if (debit && credit) {
      errors.push({ row_number: rowNumber, message: 'Both debit and credit amounts are filled in.' });
      return;
    }
    if (debit) { parsed = debit; type = type || 'expense'; }
    else if (credit) { parsed = credit; type = type || 'income'; }
    else {
      parsed = parseImportAmount(cell('amount'));
      if (parsed && !type) {
        if (parsed.sign < 0) type = 'expense';
        else if (parsed.sign > 0) type = 'income';
        else type = 'expense'; // unsigned single-amount column: default expense
      }
    }
    if (!parsed) {
      errors.push({ row_number: rowNumber, message: `Unrecognised amount "${cell('amount') || cell('debit') || cell('credit')}".` });
      return;
    }

    rows.push({
      row_number: rowNumber,
      transaction_date: date,
      type,
      amount: parsed.amount,
      note: note || null,
      category_name: cell('category') || null,
      payment_method: normalizePayment(cell('payment')),
      wallet_name: cell('wallet') || null,
    });
  });

  return { rows, errors, columns, total_rows: dataRows.length };
}

function duplicateKey(row) {
  const note = String(row.note || '').toLowerCase().replace(/\s+/g, ' ').trim();
  const date = String(row.transaction_date).slice(0, 10);
  return `${date}|${row.type}|${Number(row.amount).toFixed(2)}|${note}`;
}

const SAMPLE_CSV = [
  'Date,Type,Category,Note,Amount (INR),Payment method',
  '2026-12-01,expense,Food & Dining,Swiggy order,450.00,upi',
  '2026-12-02,income,Salary,December salary,30000.00,bank_transfer',
  '03/12/2026,expense,Transport,Metro card recharge,200,upi',
  '04/12/2026,expense,Groceries,BigBasket,1250.50,card',
  '',
].join('\r\n');

module.exports = {
  parseCsv, detectDelimiter, parseImportDate, parseImportAmount,
  detectColumns, parseImportCsv, duplicateKey, normalizePayment,
  SAMPLE_CSV, MAX_IMPORT_ROWS, MAX_CSV_CHARS,
};
