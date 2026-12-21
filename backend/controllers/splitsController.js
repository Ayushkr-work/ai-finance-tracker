'use strict';

const { pool } = require('../config/db');
const { ApiError } = require('../utils/errors');
const { num, round2, dateOnly } = require('../utils/finance');
const { equalShares, splitTotals, balancesByPerson } = require('../utils/splits');

async function loadSplits(userId) {
  const [splits] = await pool.query(
    'SELECT * FROM splits WHERE user_id = ? ORDER BY split_date DESC, id DESC', [userId],
  );
  if (!splits.length) return [];
  const [participants] = await pool.query(
    'SELECT * FROM split_participants WHERE user_id = ? ORDER BY id ASC', [userId],
  );
  const bySplit = new Map();
  for (const p of participants) {
    if (!bySplit.has(p.split_id)) bySplit.set(p.split_id, []);
    bySplit.get(p.split_id).push({
      id: p.id, name: p.name, share_amount: num(p.share_amount),
      settled: Boolean(p.settled),
      settled_at: p.settled_at,
    });
  }
  return splits.map((s) => {
    const parts = bySplit.get(s.id) || [];
    return {
      id: s.id, title: s.title, total_amount: num(s.total_amount),
      split_date: dateOnly(s.split_date), note: s.note,
      participants: parts,
      your_share: round2(num(s.total_amount) - parts.reduce((sum, p) => sum + p.share_amount, 0)),
      ...splitTotals(parts),
    };
  });
}

async function list(req, res) {
  const splits = await loadSplits(req.user.id);
  res.json({
    splits,
    balances: balancesByPerson(splits),
    total_owed_to_you: round2(splits.reduce((s, x) => s + x.owed_to_you, 0)),
  });
}

async function create(req, res) {
  const { title, total_amount: total, split_date: date, note, participants } = req.body;
  // participants: [{name, share_amount?}] — equal split when shares omitted.
  const names = (participants || []).map((p) => String(p.name || '').trim()).filter(Boolean);
  if (!names.length) throw new ApiError(400, 'Add at least one person to split with');
  const hasShares = participants.every((p) => p.share_amount != null);
  const shares = hasShares
    ? participants.map((p) => ({ name: String(p.name).trim(), share_amount: round2(p.share_amount) }))
    : equalShares(total, names);
  if (shares.some((s) => s.share_amount <= 0)) {
    throw new ApiError(400, 'Each share must be greater than 0');
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [result] = await conn.query(
      'INSERT INTO splits (user_id, title, total_amount, split_date, note) VALUES (?, ?, ?, ?, ?)',
      [req.user.id, title, total, date, note ?? null],
    );
    for (const s of shares) {
      // eslint-disable-next-line no-await-in-loop
      await conn.query(
        'INSERT INTO split_participants (split_id, user_id, name, share_amount) VALUES (?, ?, ?, ?)',
        [result.insertId, req.user.id, s.name, s.share_amount],
      );
    }
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
  const splits = await loadSplits(req.user.id);
  res.status(201).json({ split: splits[0], balances: balancesByPerson(splits) });
}

async function settle(req, res) {
  const settled = req.body.settled !== false;
  const [result] = await pool.query(
    `UPDATE split_participants SET settled = ?, settled_at = ?
     WHERE id = ? AND split_id = ? AND user_id = ?`,
    [settled ? 1 : 0, settled ? new Date() : null,
      req.params.participantId, req.params.id, req.user.id],
  );
  if (!result.affectedRows) throw new ApiError(404, 'Participant not found');
  const splits = await loadSplits(req.user.id);
  res.json({
    split: splits.find((s) => s.id === Number(req.params.id)),
    balances: balancesByPerson(splits),
  });
}

async function remove(req, res) {
  const [result] = await pool.query(
    'DELETE FROM splits WHERE id = ? AND user_id = ?', [req.params.id, req.user.id],
  );
  if (!result.affectedRows) throw new ApiError(404, 'Split not found');
  res.json({ message: 'Split deleted' });
}

module.exports = { list, create, settle, remove, loadSplits };
