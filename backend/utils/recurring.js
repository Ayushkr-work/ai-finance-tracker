'use strict';

/** Recurring-expense date logic. Pure — unit-tested. Dates are YYYY-MM-DD strings. */

function parseDate(str) {
  const [y, m, d] = String(str).slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
}
function fmt(d) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function todayStr(now = new Date()) { return fmt(now); }

/** Next due date after `dateStr` for weekly/monthly frequency (month-end safe). */
function advanceDate(dateStr, frequency) {
  const d = parseDate(dateStr);
  if (frequency === 'weekly') {
    d.setDate(d.getDate() + 7);
    return fmt(d);
  }
  // monthly: keep day-of-month, clamp to last day of target month
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + 1);
  const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, lastDay));
  return fmt(d);
}

/**
 * All occurrence dates from nextDue up to and including `today`, capped.
 * Returns { occurrences: [...], nextDue: first date after today }.
 */
function dueOccurrences(nextDue, frequency, today, cap = 60) {
  const occurrences = [];
  let cursor = String(nextDue).slice(0, 10);
  while (cursor <= today && occurrences.length < cap) {
    occurrences.push(cursor);
    cursor = advanceDate(cursor, frequency);
  }
  return { occurrences, nextDue: cursor };
}

module.exports = { advanceDate, dueOccurrences, todayStr, parseDate, fmt };
