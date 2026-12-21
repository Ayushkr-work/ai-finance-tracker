import { useState } from 'react';
import client from '../api/client';
import { useToast } from '../context/ToastContext';
import { errorMessage, formatINR } from '../utils/format';
import { paymentLabel } from '../utils/payment';
import { CheckIcon, XIcon, ZapIcon } from './Icons';

/**
 * One-line quick add: "250 swiggy" -> parse -> confirmation chip -> save.
 * onAdded() is called after a transaction is created.
 */
export default function QuickAdd({ onAdded, compact = false }) {
  const { toast, toastError } = useToast();
  const [text, setText] = useState('');
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const [hint, setHint] = useState('');

  const parse = async (e) => {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    setHint('');
    try {
      const { data } = await client.post('/ai/parse-quick-add', { text: text.trim() });
      if (data.quick_add) {
        setDraft(data.quick_add);
      } else {
        setHint('Try something like "250 swiggy" or "salary 30000".');
      }
    } catch (err) {
      toastError(errorMessage(err, 'Could not parse that.'));
    } finally {
      setBusy(false);
    }
  };

  const confirm = async () => {
    if (!draft || busy) return;
    setBusy(true);
    try {
      await client.post('/transactions', {
        category_id: draft.category_id,
        type: draft.type,
        amount: draft.amount,
        note: draft.note,
        transaction_date: draft.transaction_date,
        payment_method: draft.payment_method,
      });
      toast(`${draft.type === 'income' ? 'Income' : 'Expense'} added: ${draft.note} ${formatINR(draft.amount)}`);
      setDraft(null);
      setText('');
      onAdded?.();
    } catch (err) {
      toastError(errorMessage(err, 'Could not add that transaction.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={compact ? '' : 'card p-4'}>
      <form onSubmit={parse} className="flex items-center gap-2">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-accent-soft text-accent" aria-hidden="true">
          <ZapIcon className="h-5 w-5" />
        </span>
        <label className="sr-only" htmlFor="quick-add">Quick add a transaction</label>
        <input
          id="quick-add"
          className="input flex-1"
          type="text"
          placeholder='Quick add — try "250 swiggy" or "salary 30000"'
          value={text}
          onChange={(e) => { setText(e.target.value); setDraft(null); setHint(''); }}
          autoComplete="off"
        />
        <button type="submit" className="btn-primary shrink-0" disabled={busy || !text.trim()}>
          {busy && !draft ? 'Reading…' : 'Add'}
        </button>
      </form>
      {hint && <p className="mt-2 text-sm text-muted">{hint}</p>}
      {draft && (
        <div className="animate-msg-in mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-accent/30 bg-accent-soft px-4 py-3">
          <p className="min-w-0 flex-1 text-sm text-ink">
            <span className="font-semibold">{draft.note}</span>
            {' · '}{draft.category_name}{draft.category_source === 'history' ? ' (learned)' : ''}
            {' · '}{paymentLabel(draft.payment_method)}
            {' · '}<span className={`tnum font-semibold ${draft.type === 'income' ? 'text-positive' : ''}`}>
              {draft.type === 'income' ? '+' : '−'}{formatINR(draft.amount)}
            </span>
          </p>
          <button type="button" className="btn-primary px-3 py-2" onClick={confirm} disabled={busy}>
            <CheckIcon className="h-4 w-4" /> Confirm
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setDraft(null)}
            aria-label="Cancel quick add"
          >
            <XIcon className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}
