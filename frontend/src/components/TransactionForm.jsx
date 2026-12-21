import { useEffect, useMemo, useState } from 'react';
import client from '../api/client';
import { errorMessage, today } from '../utils/format';
import { SparklesIcon } from './Icons';

import { PAYMENT_METHODS, normalizePaymentMethod } from '../utils/payment';
export { PAYMENT_METHODS };

/**
 * Add/edit transaction. `initial` is an existing transaction or null.
 * Categories are loaded here so the form works from any page.
 */
export default function TransactionForm({ initial, onSubmit, onCancel }) {
  const [type, setType] = useState(initial?.type || 'expense');
  const [amount, setAmount] = useState(initial ? String(Number(initial.amount) || '') : '');
  const [categoryId, setCategoryId] = useState(initial?.category_id ? String(initial.category_id) : '');
  const [date, setDate] = useState(
    initial?.transaction_date ? String(initial.transaction_date).slice(0, 10) : today(),
  );
  const [paymentMethod, setPaymentMethod] = useState(normalizePaymentMethod(initial?.payment_method));
  const [walletId, setWalletId] = useState(initial?.wallet_id ? String(initial.wallet_id) : '');
  const [wallets, setWallets] = useState([]);
  const [note, setNote] = useState(initial?.note || '');
  const [categories, setCategories] = useState([]);
  const [categoriesLoading, setCategoriesLoading] = useState(true);
  const [errors, setErrors] = useState({});
  const [suggestion, setSuggestion] = useState(null);
  const [categoryTouched, setCategoryTouched] = useState(Boolean(initial?.category_id));
  const [submitError, setSubmitError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    client.get('/wallets')
      .then(({ data }) => { if (!cancelled) setWallets(data.wallets || []); })
      .catch(() => { if (!cancelled) setWallets([]); });
    client
      .get('/categories')
      .then(({ data }) => {
        if (!cancelled) setCategories(data.categories || []);
      })
      .catch((err) => {
        if (!cancelled) setSubmitError(errorMessage(err, 'Could not load categories.'));
      })
      .finally(() => {
        if (!cancelled) setCategoriesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const visibleCategories = useMemo(
    () => categories.filter((c) => !c.type || c.type === type),
    [categories, type],
  );

  // Keep the selected category valid when switching income/expense.
  useEffect(() => {
    if (categoryId && !visibleCategories.some((c) => String(c.id) === String(categoryId))) {
      setCategoryId('');
    }
  }, [visibleCategories, categoryId]);

  // Phase 3: auto-categorisation — suggest from history/keywords/AI as the
  // note is typed (only for new transactions, until the user picks manually).
  useEffect(() => {
    if (initial?.id || categoryTouched || note.trim().length < 3) {
      setSuggestion(null);
      return undefined;
    }
    let cancelled = false;
    const id = setTimeout(() => {
      client.post('/ai/suggest-category', { note: note.trim(), type })
        .then(({ data }) => {
          if (cancelled) return;
          const s = data.suggestion;
          setSuggestion(s && String(s.category_id) !== String(categoryId) ? s : null);
        })
        .catch(() => { if (!cancelled) setSuggestion(null); });
    }, 450);
    return () => { cancelled = true; clearTimeout(id); };
  }, [note, type, categoryTouched, categoryId, initial]);

  const validate = () => {
    const next = {};
    const amt = Number(amount);
    if (!amount || !Number.isFinite(amt) || amt <= 0) next.amount = 'Enter an amount greater than ₹0.';
    if (!categoryId) next.categoryId = 'Choose a category.';
    if (!date) next.date = 'Choose a date.';
    if (note.length > 255) next.note = 'Note must be 255 characters or fewer.';
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitError('');
    if (!validate()) return;
    setBusy(true);
    try {
      await onSubmit({
        category_id: Number(categoryId),
        type,
        amount: Number(amount),
        note: note.trim() || null,
        transaction_date: date,
        payment_method: paymentMethod,
        wallet_id: walletId ? Number(walletId) : null,
      });
    } catch (err) {
      setSubmitError(errorMessage(err, 'Could not save this transaction.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate>
      <div className="mb-5 grid grid-cols-2 gap-1 rounded-xl border border-border bg-surface-2 p-1" role="group" aria-label="Transaction type">
        {['expense', 'income'].map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setType(t)}
            aria-pressed={type === t}
            className={`rounded-lg py-2 text-sm font-semibold capitalize transition ${
              type === t ? 'bg-accent text-accent-ink' : 'text-muted hover:text-ink'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      <div className="space-y-4">
        <div>
          <label className="label" htmlFor="tx-amount">Amount (₹)</label>
          <input
            id="tx-amount"
            className="input"
            type="number"
            inputMode="decimal"
            min="0"
            step="0.01"
            placeholder="e.g. 450"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            autoFocus
          />
          {errors.amount && <p className="field-error">{errors.amount}</p>}
        </div>

<div>
          <label className="label" htmlFor="tx-note">Note <span className="font-normal text-muted">(optional)</span></label>
          <input
            id="tx-note"
            className="input"
            type="text"
            placeholder={type === 'expense' ? 'e.g. Groceries at local store' : 'e.g. Monthly salary'}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={255}
          />
          {errors.note && <p className="field-error">{errors.note}</p>}
        </div>

        <div>
          <label className="label" htmlFor="tx-category">Category</label>
          <select
            id="tx-category"
            className="input"
            value={categoryId}
            onChange={(e) => { setCategoryId(e.target.value); setCategoryTouched(true); setSuggestion(null); }}
            disabled={categoriesLoading}
          >
            <option value="">{categoriesLoading ? 'Loading categories…' : 'Select a category'}</option>
            {visibleCategories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.icon ? `${c.icon} ` : ''}{c.name}
              </option>
            ))}
          </select>
          {suggestion && (
            <button
              type="button"
              onClick={() => { setCategoryId(String(suggestion.category_id)); setSuggestion(null); }}
              className="animate-msg-in mt-2 inline-flex items-center gap-1.5 rounded-full border border-accent/40 bg-accent-soft px-3 py-1.5 text-xs font-semibold text-ink transition hover:border-accent"
            >
              <SparklesIcon className="h-3.5 w-3.5 text-accent" />
              Suggested: {suggestion.category_name}
              <span className="font-normal text-muted">
                ({suggestion.source === 'history'
                  ? `you used this ${suggestion.times_used || 1}× before`
                  : suggestion.source === 'gemini' ? 'AI' : 'keyword match'}
                {' · '}{Math.round((suggestion.confidence || 0) * 100)}%)
              </span>
            </button>
          )}
          {errors.categoryId && <p className="field-error">{errors.categoryId}</p>}
          {!categoriesLoading && visibleCategories.length === 0 && !submitError && (
            <p className="field-error">No {type} categories available yet.</p>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="tx-date">Date</label>
            <input id="tx-date" className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            {errors.date && <p className="field-error">{errors.date}</p>}
          </div>
          <div>
            <label className="label" htmlFor="tx-payment">Payment method</label>
            <select id="tx-payment" className="input" value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}>
              {PAYMENT_METHODS.map((m) => (
                <option key={m.value} value={m.value}>{m.label}</option>
              ))}
            </select>
          </div>
        </div>

        {wallets.length > 0 && (
          <div>
            <label className="label" htmlFor="tx-wallet">Wallet</label>
            <select id="tx-wallet" className="input" value={walletId} onChange={(e) => setWalletId(e.target.value)}>
              <option value="">Default wallet</option>
              {wallets.map((w) => (
                <option key={w.id} value={w.id}>{w.name}{w.is_default ? ' (default)' : ''}</option>
              ))}
            </select>
          </div>
        )}

      </div>

      {submitError && (
        <p className="mt-4 rounded-[10px] border border-negative/30 bg-negative-soft px-3 py-2.5 text-sm text-negative" role="alert">
          {submitError}
        </p>
      )}

      <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <button type="button" className="btn-secondary" onClick={onCancel} disabled={busy}>Cancel</button>
        <button type="submit" className="btn-primary" disabled={busy || categoriesLoading}>
          {busy ? 'Saving…' : initial ? 'Save changes' : `Add ${type}`}
        </button>
      </div>
    </form>
  );
}
