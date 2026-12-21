'use strict';

/** No-spend streak + heatmap helpers. Pure — unit-tested. */

function fmt(d) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * spendByDay: Map/object of 'YYYY-MM-DD' -> expense total.
 * Current streak = consecutive no-spend days ending today (or yesterday if
 * today already has spending, streak is 0).
 */
function currentStreak(spendByDay, now = new Date()) {
  const get = (key) => (spendByDay instanceof Map ? spendByDay.get(key) : spendByDay[key]) || 0;
  let streak = 0;
  const cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  while (get(fmt(cursor)) <= 0) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
    if (streak > 3650) break;
  }
  return streak;
}

/** Last `days` days ending today: [{ date, amount }] oldest first. */
function heatmapDays(spendByDay, days = 119, now = new Date()) {
  const get = (key) => (spendByDay instanceof Map ? spendByDay.get(key) : spendByDay[key]) || 0;
  const out = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const key = fmt(d);
    out.push({ date: key, amount: Math.round(Number(get(key)) * 100) / 100 });
  }
  return out;
}

module.exports = { currentStreak, heatmapDays };
