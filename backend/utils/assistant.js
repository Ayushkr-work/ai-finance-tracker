'use strict';

/** Deterministic fallback answers for the AI assistant (no Gemini key needed). */

const inr = new Intl.NumberFormat('en-IN', {
  style: 'currency', currency: 'INR', maximumFractionDigits: 0,
});
function formatINR(v) {
  const n = Number(v);
  return inr.format(Number.isFinite(n) ? n : 0);
}

const KEY_NOTE = '\n\n_Tip: add a free GEMINI_API_KEY in backend/.env to unlock full AI chat._';

/**
 * summary shape (built by aiController from real aggregates):
 * { month_label, spent_this_month, spent_this_year, income_this_month, savings,
 *   savings_rate_percent, budget_left, total_budget,
 *   category_breakdown: [{category, amount, percent}],
 *   budgets: [{category_name, spent, limit, percent, state}],
 *   goals: [{title, current_amount, target_amount, progress_percent, status, required_monthly_saving}],
 *   wallets: [{name, balance}], upcoming_recurring: [{name, amount, next_due_date}],
 *   no_spend_streak, top_notes: [{note, amount, count}] }
 */
function fallbackAnswer(question, s) {
  const q = String(question || '').toLowerCase();
  const top = s.category_breakdown && s.category_breakdown[0];

  // Affordability: "can I afford a 5000 phone / ₹5,000"
  const affordMatch = q.match(/afford[^0-9₹]*[₹]?\s*([\d][\d,]*)/) || (q.includes('afford') ? q.match(/([\d][\d,]*)/) : null);
  if (q.includes('afford') && affordMatch) {
    const price = Number(affordMatch[1].replace(/,/g, ''));
    const walletTotal = (s.wallets || []).reduce((sum, w) => sum + Number(w.balance || 0), 0);
    const cushion = s.savings != null ? Number(s.savings) : 0;
    const verdict = price <= cushion
      ? `Yes — it fits within this month's savings of ${formatINR(cushion)}, and you'd still have ${formatINR(cushion - price)} left over.`
      : price <= cushion + Math.max(0, Number(s.budget_left) || 0)
        ? `It's tight. This month's savings are ${formatINR(cushion)}, so a ${formatINR(price)} purchase would dip into your remaining budget of ${formatINR(s.budget_left)}. Doable, but keep other spending low.`
        : `Not comfortably right now. This month's savings are ${formatINR(cushion)} and budget left is ${formatINR(s.budget_left)} — a ${formatINR(price)} purchase would push you into the red. Saving ${formatINR(Math.ceil((price - Math.max(cushion, 0)) / 2))}/month for 2 months would cover it.`;
    const walletLine = walletTotal ? ` Your wallets currently hold ${formatINR(walletTotal)} in total.` : '';
    return verdict + walletLine + KEY_NOTE;
  }

  if (/\b(budget|budgets|overspent|over budget|limit)\b/.test(q)) {
    if (!s.budgets || !s.budgets.length) {
      return `You don't have any budgets set yet. Head to the Budgets page to set monthly limits per category — then I can warn you before you overspend.${KEY_NOTE}`;
    }
    const lines = s.budgets.map((b) => {
      const state = b.state === 'overspent' ? '🔴 over limit' : b.state === 'warning' ? '🟠 close to limit' : '🟢 on track';
      return `• ${b.category_name}: ${formatINR(b.spent)} of ${formatINR(b.limit)} (${Math.round(b.percent)}%) — ${state}`;
    });
    return `Here's how your ${s.month_label} budgets look (total left: ${formatINR(s.budget_left)} of ${formatINR(s.total_budget)}):\n${lines.join('\n')}${KEY_NOTE}`;
  }

  if (/\b(goal|goals|save for|laptop|trip|emergency)\b/.test(q) && s.goals && s.goals.length) {
    const lines = s.goals.map((g) => `• ${g.title}: ${formatINR(g.current_amount)} of ${formatINR(g.target_amount)} (${Math.round(g.progress_percent)}%, ${g.status.replace('_', ' ')}) — needs ${formatINR(g.required_monthly_saving)}/month`);
    return `Your savings goals:\n${lines.join('\n')}${KEY_NOTE}`;
  }

  if (/\b(save|savings|saved|income|earn)\b/.test(q)) {
    return `In ${s.month_label} you earned ${formatINR(s.income_this_month)}, spent ${formatINR(s.spent_this_month)}, and saved ${formatINR(s.savings)} (${Math.round(s.savings_rate_percent || 0)}% of income).${top ? ` Your biggest category was ${top.category} at ${formatINR(top.amount)}.` : ''}${KEY_NOTE}`;
  }

  if (/\b(wallet|balance|how much money|left)\b/.test(q) && s.wallets && s.wallets.length) {
    const lines = s.wallets.map((w) => `• ${w.name}: ${formatINR(w.balance)}`);
    const total = s.wallets.reduce((sum, w) => sum + Number(w.balance || 0), 0);
    return `Your wallet balances (total ${formatINR(total)}):\n${lines.join('\n')}${KEY_NOTE}`;
  }

  if (/\b(recurring|subscription|upcoming|due|rent due)\b/.test(q)) {
    if (!s.upcoming_recurring || !s.upcoming_recurring.length) {
      return `No recurring expenses set up yet. Add rent, subscriptions or bills on the Money page and I'll track what's due.${KEY_NOTE}`;
    }
    const lines = s.upcoming_recurring.map((r) => `• ${r.name}: ${formatINR(r.amount)} due ${r.next_due_date}`);
    return `Upcoming recurring expenses:\n${lines.join('\n')}${KEY_NOTE}`;
  }

  if (/\b(streak|no.?spend)\b/.test(q)) {
    return `Your current no-spend streak is ${s.no_spend_streak || 0} day${s.no_spend_streak === 1 ? '' : 's'}. Keep it going — every no-spend day moves your goals closer.${KEY_NOTE}`;
  }

  if (/\b(year|yearly|annual)\b/.test(q)) {
    return `You've spent ${formatINR(s.spent_this_year)} so far this year. This month (${s.month_label}) it's ${formatINR(s.spent_this_month)} against ${formatINR(s.income_this_month)} income.${KEY_NOTE}`;
  }

  // Default: where did I spend most / summary
  if (top) {
    const top3 = s.category_breakdown.slice(0, 3)
      .map((c) => `• ${c.category}: ${formatINR(c.amount)} (${Math.round(c.percent)}%)`)
      .join('\n');
    return `In ${s.month_label} you've spent ${formatINR(s.spent_this_month)} of ${formatINR(s.income_this_month)} income, saving ${formatINR(s.savings)}.\n\nTop categories:\n${top3}\n\nBudget left: ${formatINR(s.budget_left)}. Ask me about budgets, goals, or "can I afford…?" — or just type "250 swiggy" to add an expense.${KEY_NOTE}`;
  }
  return `I don't see any spending recorded for ${s.month_label} yet. Add a transaction, or just type something like "250 swiggy" here and I'll add it for you.${KEY_NOTE}`;
}

module.exports = { fallbackAnswer, formatINR };
