'use strict';

/**
 * Quick-add parser: turns "250 swiggy", "paid 500 for groceries",
 * "salary 30000", "₹1,200 uber yesterday upi" into a transaction draft.
 * Pure functions — unit-tested in tests/phase2.test.js.
 */

const CATEGORY_KEYWORDS = [
  ['Food & Dining', ['swiggy', 'zomato', 'restaurant', 'food', 'pizza', 'burger', 'coffee', 'cafe', 'lunch', 'dinner', 'breakfast', 'snacks', 'chai', 'biryani', 'dominos', 'mcdonald', 'kfc', 'eat']],
  ['Groceries', ['groceries', 'grocery', 'bigbasket', 'blinkit', 'zepto', 'vegetables', 'sabzi', 'milk', 'kirana', 'supermarket']],
  ['Transport', ['uber', 'ola', 'cab', 'taxi', 'petrol', 'diesel', 'fuel', 'metro', 'bus', 'train', 'auto', 'rickshaw', 'parking', 'toll']],
  ['Shopping', ['amazon', 'flipkart', 'myntra', 'shopping', 'clothes', 'shoes', 'shirt', 'jeans', 'meesho', 'ajio']],
  ['Bills & Utilities', ['electricity', 'bill', 'recharge', 'jio', 'airtel', 'internet', 'wifi', 'broadband', 'netflix', 'spotify', 'subscription', 'mobile', 'dth', 'gas']],
  ['Rent', ['rent', 'house rent', 'room rent', 'pg']],
  ['Entertainment', ['movie', 'cinema', 'pvr', 'game', 'gaming', 'concert', 'bookmyshow']],
  ['Health', ['pharmacy', 'medicine', 'doctor', 'hospital', 'medical', 'gym', 'fitness', 'apollo']],
  ['Education', ['course', 'udemy', 'coursera', 'book', 'books', 'tuition', 'fees', 'exam', 'college']],
  ['Travel', ['flight', 'hotel', 'trip', 'travel', 'vacation', 'makemytrip', 'irctc', 'goa']],
  ['Salary', ['salary', 'paycheck', 'stipend']],
  ['Freelance', ['freelance', 'client payment', 'project payout']],
];

const INCOME_WORDS = ['salary', 'stipend', 'freelance', 'received', 'credited', 'income', 'payout', 'bonus', 'refund', 'sold', 'earned', 'got paid'];
const PAYMENT_WORDS = [
  ['upi', ['upi', 'gpay', 'google pay', 'phonepe', 'paytm']],
  ['cash', ['cash']],
  ['card', ['card', 'credit card', 'debit card']],
  ['bank_transfer', ['bank transfer', 'neft', 'imps', 'bank']],
];

function guessCategory(text) {
  const lower = ` ${String(text || '').toLowerCase()} `;
  for (const [category, keywords] of CATEGORY_KEYWORDS) {
    if (keywords.some((k) => lower.includes(k))) return category;
  }
  return null;
}

function parseAmount(text) {
  // Handles 250, 1,200, ₹500, rs 500, 1.5k, 2 lakh? (k only, keep simple)
  const m = String(text).match(/(?:₹|rs\.?|inr)?\s*([\d][\d,]*(?:\.\d+)?)\s*(k)?\b/i);
  if (!m) return null;
  let amount = Number(m[1].replace(/,/g, ''));
  if (!Number.isFinite(amount) || amount <= 0) return null;
  if (m[2]) amount *= 1000;
  return Math.round(amount * 100) / 100;
}

function isoDate(d) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * Returns { amount, type, note, category_name, payment_method, transaction_date }
 * or null when no amount is present (i.e. not a quick-add message).
 */
function parseQuickAdd(input, now = new Date()) {
  const text = String(input || '').trim();
  if (!text) return null;
  const amount = parseAmount(text);
  if (amount == null) return null;

  const lower = text.toLowerCase();
  // A question like "can I afford a 5000 phone?" is not a quick-add.
  if (/\b(can i afford|afford|should i|how much|what|where|when|why)\b/.test(lower) || text.includes('?')) {
    return null;
  }

  const isIncome = INCOME_WORDS.some((w) => lower.includes(w));
  const type = isIncome ? 'income' : 'expense';

  let paymentMethod = null;
  for (const [method, words] of PAYMENT_WORDS) {
    if (words.some((w) => lower.includes(w))) { paymentMethod = method; break; }
  }

  let date = new Date(now);
  if (/\byesterday\b/.test(lower)) date.setDate(date.getDate() - 1);
  else if (/\btomorrow\b/.test(lower)) date.setDate(date.getDate() + 1);

  // Note = text minus amount, filler verbs and payment/date words.
  let note = text
    .replace(/(?:₹|rs\.?|inr)?\s*[\d][\d,]*(?:\.\d+)?\s*k?\b/i, ' ')
    .replace(/\b(paid|spent|spend|bought|buy|for|on|at|via|using|yesterday|today|tomorrow|upi|gpay|phonepe|paytm|cash|card|credit|debit|bank transfer|neft|imps)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[-–—:]+|[-–—:]+$/g, '')
    .trim();
  if (!note) note = isIncome ? 'Income' : 'Expense';
  note = note.charAt(0).toUpperCase() + note.slice(1);

  const categoryName = guessCategory(text) || (isIncome ? 'Other Income' : 'Other');

  return {
    amount,
    type,
    note: note.slice(0, 255),
    category_name: categoryName,
    payment_method: paymentMethod || 'upi',
    transaction_date: isoDate(date),
  };
}

module.exports = { parseQuickAdd, guessCategory, parseAmount };
