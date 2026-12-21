import { useEffect, useMemo, useState } from 'react';
import client from '../api/client';
import { clampPercent, errorMessage, formatINR } from '../utils/format';
import { AlertIcon, PencilIcon, TrashIcon } from './Icons';

/** Derive display state from the API state, falling back to percent thresholds. */
export function budgetState(budget) {
  if (budget?.state) return budget.state;
  const percent = Number(budget?.percent) || 0;
  if (percent >= 100) return 'overspent';
  if (percent >= 80) return 'warning';
  return 'ok';
}

const STATE_STYLES = {
  ok: { bar: 'var(--accent)', badge: 'border-accent/30 bg-accent-soft text-accent', label: 'On track' },
  warning: { bar: '#C47F42', badge: 'border-warning/30 bg-warning-soft text-warning', label: 'Near limit' },
  overspent: { bar: '#B42318', badge: 'border-negative/30 bg-negative-soft text-negative', label: 'Overspent' },
};

export default function BudgetBar({ budget, onEdit, onDelete }) {
  const limit = Number(budget.monthly_limit) || 0;
  const spent = Number(budget.spent) || 0;
  const percent = budget.percent != null ? Number(budget.percent) : limit > 0 ? (spent / limit) * 100 : 0;
  const state = budgetState({ ...budget, percent });
  const styles = STATE_STYLES[state] || STATE_STYLES.ok;
  const left = limit - spent;
  const [barWidth, setBarWidth] = useState(0);
  useEffect(() => {
    const id = requestAnimationFrame(() => setBarWidth(clampPercent(percent)));
    return () => cancelAnimationFrame(id);
  }, [percent]);

  return (
    <article className="card card-hover p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate text-base font-semibold text-ink">{budget.category_name || 'Category'}</h3>
          <p className="tnum mt-0.5 text-sm text-muted">
            {formatINR(spent)} of {formatINR(limit)}
          </p>
        </div>
        <span className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold ${styles.badge}`}>
          {state !== 'ok' && <AlertIcon className="h-3.5 w-3.5" />}
          {styles.label}
        </span>
      </div>

      <div
        className="mt-4 h-2.5 overflow-hidden rounded-full bg-surface-2"
        role="progressbar"
        aria-valuenow={Math.round(percent)}
        aria-valuemin="0"
        aria-valuemax="100"
        aria-label={`${budget.category_name || 'Category'} budget used`}
      >
        <div className="progress-fill h-full rounded-full" style={{ width: `${barWidth}%`, background: styles.bar }} />
      </div>

      <div className="mt-2 flex items-center justify-between text-sm">
        <span className="tnum text-muted">{Math.round(percent)}% used</span>
        <span className={`tnum ${left < 0 ? 'font-medium text-negative' : 'text-muted'}`}>
          {left >= 0 ? `${formatINR(left)} left` : `${formatINR(Math.abs(left))} over`}
        </span>
      </div>

      {(onEdit || onDelete) && (
        <div className="mt-4 flex justify-end gap-2 border-t border-border pt-4">
          {onEdit && (
            <button type="button" className="icon-btn" onClick={() => onEdit(budget)} aria-label={`Edit ${budget.category_name} budget`}>
              <PencilIcon className="h-4 w-4" />
            </button>
          )}
          {onDelete && (
            <button type="button" className="icon-btn hover:text-negative" onClick={() => onDelete(budget)} aria-label={`Delete ${budget.category_name} budget`}>
              <TrashIcon className="h-4 w-4" />
            </button>
          )}
        </div>
      )}
    </article>
  );
}

export function BudgetForm({ initial, existingCategoryIds = [], onSubmit, onCancel }) {
  const [categoryId, setCategoryId] = useState(initial?.category_id ? String(initial.category_id) : '');
  const [monthlyLimit, setMonthlyLimit] = useState(initial ? String(Number(initial.monthly_limit) || '') : '');
  const [categories, setCategories] = useState([]);
  const [categoriesLoading, setCategoriesLoading] = useState(true);
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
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

  const expenseCategories = useMemo(
    () => categories.filter((c) => !c.type || c.type === 'expense'),
    [categories],
  );

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitError('');
    const next = {};
    if (!categoryId) next.categoryId = 'Choose a category.';
    if (!monthlyLimit || Number(monthlyLimit) <= 0) next.monthlyLimit = 'Enter a limit greater than ₹0.';
    setErrors(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      await onSubmit({ category_id: Number(categoryId), monthly_limit: Number(monthlyLimit) });
    } catch (err) {
      setSubmitError(errorMessage(err, 'Could not save this budget.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate>
      <div className="space-y-4">
        <div>
          <label className="label" htmlFor="budget-category">Category</label>
          <select
            id="budget-category"
            className="input"
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            disabled={categoriesLoading || Boolean(initial)}
          >
            <option value="">{categoriesLoading ? 'Loading categories…' : 'Select a category'}</option>
            {expenseCategories.map((c) => {
              const alreadyBudgeted = !initial && existingCategoryIds.includes(Number(c.id));
              return (
                <option key={c.id} value={c.id} disabled={alreadyBudgeted}>
                  {c.icon ? `${c.icon} ` : ''}{c.name}{alreadyBudgeted ? ' (already has a budget)' : ''}
                </option>
              );
            })}
          </select>
          {initial && <p className="mt-1.5 text-sm text-muted">Category can&apos;t be changed — delete and recreate to budget a different one.</p>}
          {errors.categoryId && <p className="field-error">{errors.categoryId}</p>}
        </div>
        <div>
          <label className="label" htmlFor="budget-limit">Monthly limit (₹)</label>
          <input
            id="budget-limit"
            className="input"
            type="number"
            inputMode="decimal"
            min="0"
            step="0.01"
            placeholder="e.g. 8000"
            value={monthlyLimit}
            onChange={(e) => setMonthlyLimit(e.target.value)}
            autoFocus={Boolean(initial)}
          />
          {errors.monthlyLimit && <p className="field-error">{errors.monthlyLimit}</p>}
        </div>
      </div>

      {submitError && (
        <p className="animate-fade mt-4 rounded-[10px] border border-negative/30 bg-negative-soft px-3 py-2.5 text-sm text-negative" role="alert">
          {submitError}
        </p>
      )}

      <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <button type="button" className="btn-secondary" onClick={onCancel} disabled={busy}>Cancel</button>
        <button type="submit" className="btn-primary" disabled={busy || categoriesLoading}>
          {busy ? 'Saving…' : initial ? 'Save changes' : 'Create budget'}
        </button>
      </div>
    </form>
  );
}
