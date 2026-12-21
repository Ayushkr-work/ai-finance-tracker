import { useCallback, useEffect, useState } from 'react';
import client from '../api/client';
import BudgetBar, { BudgetForm, budgetState } from '../components/BudgetBar';
import { AlertIcon, PlusIcon } from '../components/Icons';
import { PageHeader } from '../components/Layout';
import { ConfirmDialog, Modal } from '../components/Modal';
import { EmptyState, ErrorState, Skeleton } from '../components/States';
import StatCard from '../components/StatCard';
import { useToast } from '../context/ToastContext';
import { currentMonth, errorMessage, formatINR, monthLabel } from '../utils/format';

export default function Budgets() {
  const { toast, toastError } = useToast();
  const [month, setMonth] = useState(currentMonth());
  const [budgets, setBudgets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await client.get('/budgets/status', { params: { month } });
      setBudgets(data.budgets || []);
    } catch (err) {
      setError(errorMessage(err, 'Could not load your budgets.'));
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSubmit = async (payload) => {
    if (editing) {
      await client.put(`/budgets/${editing.id}`, payload);
      toast('Budget updated.');
    } else {
      await client.post('/budgets', payload);
      toast('Budget created.');
    }
    setFormOpen(false);
    setEditing(null);
    load();
  };

  const handleDelete = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      await client.delete(`/budgets/${deleting.id}`);
      toast('Budget deleted.');
      setDeleting(null);
      load();
    } catch (err) {
      toastError(errorMessage(err, 'Could not delete this budget.'));
    } finally {
      setDeleteBusy(false);
    }
  };

  const totalLimit = budgets.reduce((sum, b) => sum + (Number(b.monthly_limit) || 0), 0);
  const totalSpent = budgets.reduce((sum, b) => sum + (Number(b.spent) || 0), 0);
  const warningCount = budgets.filter((b) => budgetState(b) === 'warning').length;
  const overspentCount = budgets.filter((b) => budgetState(b) === 'overspent').length;

  return (
    <>
      <PageHeader
        title="Budgets"
        subtitle={`Monthly limits by category for ${monthLabel(month)}.`}
        action={
          <div className="flex flex-wrap items-center gap-3">
            <div>
              <label className="sr-only" htmlFor="budgets-month">Budget month</label>
              <input
                id="budgets-month"
                type="month"
                className="input w-auto"
                value={month}
                onChange={(e) => e.target.value && setMonth(e.target.value)}
              />
            </div>
            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                setEditing(null);
                setFormOpen(true);
              }}
            >
              <PlusIcon className="h-4 w-4" /> New budget
            </button>
          </div>
        }
      />

      {error && !loading ? (
        <ErrorState message={error} onRetry={load} />
      ) : loading && budgets.length === 0 ? (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-28" />
            ))}
          </div>
          <div className="stagger mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-44" />
            ))}
          </div>
        </>
      ) : budgets.length === 0 ? (
        <div className="card">
          <EmptyState
            title="No budgets yet"
            message="Set a monthly limit for categories like food, transport or shopping, and get a warning before you overspend."
            action={
              <button
                type="button"
                className="btn-primary"
                onClick={() => {
                  setEditing(null);
                  setFormOpen(true);
                }}
              >
                <PlusIcon className="h-4 w-4" /> Create a budget
              </button>
            }
          />
        </div>
      ) : (
        <div className={loading ? 'opacity-60 transition-opacity' : 'transition-opacity'}>
          <section className="grid gap-4 sm:grid-cols-3" aria-label="Budget totals">
            <StatCard label="Total budgeted" value={formatINR(totalLimit)} sub={`for ${monthLabel(month)}`} />
            <StatCard
              label="Spent against budgets"
              value={formatINR(totalSpent)}
              sub={totalLimit > 0 ? `${Math.round((totalSpent / totalLimit) * 100)}% of total limit` : undefined}
            />
            <StatCard
              label="Remaining"
              value={formatINR(totalLimit - totalSpent)}
              tone={totalLimit - totalSpent < 0 ? 'negative' : 'positive'}
            />
          </section>

          {(warningCount > 0 || overspentCount > 0) && (
            <p className="mt-4 flex items-start gap-2 rounded-2xl border border-warning/30 bg-warning-soft px-5 py-4 text-sm text-ink" role="alert">
              <AlertIcon className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
              <span>
                {overspentCount > 0 && (
                  <>
                    <strong className="font-semibold">{overspentCount} budget{overspentCount === 1 ? '' : 's'} overspent</strong>
                    {warningCount > 0 ? ' and ' : '.'}
                  </>
                )}
                {warningCount > 0 && (
                  <>
                    <strong className="font-semibold">{warningCount} budget{warningCount === 1 ? '' : 's'} at 80% or more</strong> of the limit.
                  </>
                )}
              </span>
            </p>
          )}

          <section className="stagger mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-label="Category budgets">
            {budgets.map((budget) => (
              <BudgetBar
                key={budget.id ?? budget.category_id}
                budget={budget}
                onEdit={(b) => {
                  setEditing(b);
                  setFormOpen(true);
                }}
                onDelete={setDeleting}
              />
            ))}
          </section>
        </div>
      )}

      <Modal open={formOpen} title={editing ? 'Edit budget' : 'New budget'} onClose={() => setFormOpen(false)}>
        {formOpen && (
          <BudgetForm
            key={editing?.id ?? 'new'}
            initial={editing}
            existingCategoryIds={budgets.map((b) => Number(b.category_id))}
            onSubmit={handleSubmit}
            onCancel={() => setFormOpen(false)}
          />
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete budget?"
        message={
          deleting
            ? `This will remove the monthly budget for ${deleting.category_name || 'this category'}. Your transactions will not be affected.`
            : ''
        }
        busy={deleteBusy}
        onConfirm={handleDelete}
        onClose={() => setDeleting(null)}
      />
    </>
  );
}
