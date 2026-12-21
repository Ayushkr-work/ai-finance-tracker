'use strict';

/** Split-expense math. Pure — unit-tested. */

const { round2 } = require('./finance');

/**
 * Equal shares for `names` plus the payer. Remainder paise go to the payer's
 * own share so participant shares always sum cleanly.
 * Returns [{ name, share_amount }] for participants only (payer excluded).
 */
function equalShares(totalAmount, names) {
  const total = round2(totalAmount);
  const people = (names || []).map((n) => String(n).trim()).filter(Boolean);
  if (!people.length) return [];
  const each = Math.floor((total / (people.length + 1)) * 100) / 100;
  return people.map((name) => ({ name, share_amount: each }));
}

function splitTotals(participants) {
  const owed = round2((participants || [])
    .filter((p) => !p.settled)
    .reduce((s, p) => s + Number(p.share_amount || 0), 0));
  const settled = round2((participants || [])
    .filter((p) => p.settled)
    .reduce((s, p) => s + Number(p.share_amount || 0), 0));
  return { owed_to_you: owed, settled_amount: settled };
}

/** Per-person net owed across all splits: [{ name, owed }] sorted desc. */
function balancesByPerson(splits) {
  const map = new Map();
  for (const split of splits || []) {
    for (const p of split.participants || []) {
      if (p.settled) continue;
      map.set(p.name, round2((map.get(p.name) || 0) + Number(p.share_amount || 0)));
    }
  }
  return [...map.entries()]
    .map(([name, owed]) => ({ name, owed }))
    .filter((b) => b.owed > 0)
    .sort((a, b) => b.owed - a.owed);
}

module.exports = { equalShares, splitTotals, balancesByPerson };
