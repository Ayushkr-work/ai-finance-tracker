import { useState } from 'react';
import { errorMessage } from '../utils/format';
import { CATEGORY_COLORS, refineColor } from '../utils/palette';

const COLOR_OPTIONS = CATEGORY_COLORS;

function FormShell({ submitError, busy, submitLabel, onCancel, children, onSubmit }) {
  return (
    <form onSubmit={onSubmit} noValidate>
      <div className="space-y-4">{children}</div>
      {submitError && (
        <p className="mt-4 rounded-[10px] border border-negative/30 bg-negative-soft px-3 py-2.5 text-sm text-negative" role="alert">
          {submitError}
        </p>
      )}
      <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <button type="button" className="btn-secondary" onClick={onCancel} disabled={busy}>Cancel</button>
        <button type="submit" className="btn-primary" disabled={busy}>
          {busy ? 'Saving…' : submitLabel}
        </button>
      </div>
    </form>
  );
}

export function GoalForm({ initial, onSubmit, onCancel }) {
  const [title, setTitle] = useState(initial?.title || '');
  const [targetAmount, setTargetAmount] = useState(initial ? String(Number(initial.target_amount) || '') : '');
  const [currentAmount, setCurrentAmount] = useState(initial ? String(Number(initial.current_amount) || 0) : '0');
  const [targetDate, setTargetDate] = useState(initial?.target_date ? String(initial.target_date).slice(0, 10) : '');
  const [color, setColor] = useState(initial?.color ? refineColor(initial.color) : COLOR_OPTIONS[0]);
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitError('');
    const next = {};
    if (!title.trim()) next.title = 'Give your goal a name.';
    if (!targetAmount || Number(targetAmount) <= 0) next.targetAmount = 'Enter a target greater than ₹0.';
    if (currentAmount !== '' && Number(currentAmount) < 0) next.currentAmount = 'Already saved cannot be negative.';
    if (Number(currentAmount) > Number(targetAmount) && Number(targetAmount) > 0) {
      next.currentAmount = 'Already saved cannot be more than the target.';
    }
    if (!targetDate) next.targetDate = 'Pick a target date so we can calculate your monthly saving.';
    else if (new Date(targetDate) < new Date(new Date().toDateString())) next.targetDate = 'Target date should be in the future.';
    setErrors(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      await onSubmit({
        title: title.trim(),
        target_amount: Number(targetAmount),
        current_amount: Number(currentAmount) || 0,
        target_date: targetDate || null,
        color,
      });
    } catch (err) {
      setSubmitError(errorMessage(err, 'Could not save this goal.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormShell submitError={submitError} busy={busy} submitLabel={initial ? 'Save changes' : 'Create goal'} onCancel={onCancel} onSubmit={handleSubmit}>
      <div>
        <label className="label" htmlFor="goal-title">Goal name</label>
        <input id="goal-title" className="input" type="text" placeholder="e.g. New laptop" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus />
        {errors.title && <p className="field-error">{errors.title}</p>}
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="goal-target">Target amount (₹)</label>
          <input id="goal-target" className="input" type="number" inputMode="decimal" min="0" step="0.01" placeholder="e.g. 60000" value={targetAmount} onChange={(e) => setTargetAmount(e.target.value)} />
          {errors.targetAmount && <p className="field-error">{errors.targetAmount}</p>}
        </div>
        <div>
          <label className="label" htmlFor="goal-current">Already saved (₹)</label>
          <input id="goal-current" className="input" type="number" inputMode="decimal" min="0" step="0.01" value={currentAmount} onChange={(e) => setCurrentAmount(e.target.value)} />
          {errors.currentAmount && <p className="field-error">{errors.currentAmount}</p>}
        </div>
      </div>
      <div>
        <label className="label" htmlFor="goal-date">Target date</label>
        <input id="goal-date" className="input" type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} />
        {errors.targetDate && <p className="field-error">{errors.targetDate}</p>}
      </div>
      <div>
        <span className="label">Colour</span>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Goal colour">
          {COLOR_OPTIONS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setColor(c)}
              aria-label={`Use colour ${c}`}
              aria-pressed={color === c}
              className={`h-9 w-9 rounded-full transition-all duration-200 ${color === c ? 'scale-110 ring-2 ring-accent ring-offset-2 ring-offset-[var(--surface)]' : 'hover:scale-110 active:scale-95'}`}
              style={{ background: c }}
            />
          ))}
        </div>
      </div>
    </FormShell>
  );
}

export function ContributionForm({ goal, onSubmit, onCancel }) {
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitError('');
    if (!amount || Number(amount) <= 0) {
      setErrors({ amount: 'Enter an amount greater than ₹0.' });
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      await onSubmit({ amount: Number(amount), note: note.trim() || null });
    } catch (err) {
      setSubmitError(errorMessage(err, 'Could not add this contribution.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormShell submitError={submitError} busy={busy} submitLabel="Add money" onCancel={onCancel} onSubmit={handleSubmit}>
      <p className="text-sm text-muted">
        Adding to <span className="font-medium text-ink">{goal?.title}</span>. This increases the amount saved towards the goal.
      </p>
      <div>
        <label className="label" htmlFor="contrib-amount">Amount (₹)</label>
        <input id="contrib-amount" className="input" type="number" inputMode="decimal" min="0" step="0.01" placeholder="e.g. 2000" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus />
        {errors.amount && <p className="field-error">{errors.amount}</p>}
      </div>
      <div>
        <label className="label" htmlFor="contrib-note">Note <span className="font-normal text-muted">(optional)</span></label>
        <input id="contrib-note" className="input" type="text" placeholder="e.g. Monthly saving" value={note} onChange={(e) => setNote(e.target.value)} maxLength={255} />
      </div>
    </FormShell>
  );
}
