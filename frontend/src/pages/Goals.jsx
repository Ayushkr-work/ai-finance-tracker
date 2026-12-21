import { useCallback, useEffect, useState } from 'react';
import client from '../api/client';
import GoalCard from '../components/GoalCard';
import { ContributionForm, GoalForm } from '../components/GoalForms';
import { PlusIcon } from '../components/Icons';
import { PageHeader } from '../components/Layout';
import { ConfirmDialog, Modal } from '../components/Modal';
import { EmptyState, ErrorState, Skeleton } from '../components/States';
import { useToast } from '../context/ToastContext';
import { errorMessage, formatINR } from '../utils/format';

export default function Goals() {
  const { toast, toastError } = useToast();
  const [goals, setGoals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [contributing, setContributing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await client.get('/goals');
      setGoals(data.goals || []);
    } catch (err) {
      setError(errorMessage(err, 'Could not load your goals.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleSubmit = async (payload) => {
    if (editing) {
      await client.put(`/goals/${editing.id}`, payload);
      toast('Goal updated.');
    } else {
      await client.post('/goals', payload);
      toast('Goal created.');
    }
    setFormOpen(false);
    setEditing(null);
    load();
  };

  const handleContribute = async (payload) => {
    await client.post(`/goals/${contributing.id}/contributions`, payload);
    toast(`Added ${formatINR(payload.amount)} to ${contributing.title}.`);
    setContributing(null);
    load();
  };

  const handleDelete = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      await client.delete(`/goals/${deleting.id}`);
      toast('Goal deleted.');
      setDeleting(null);
      load();
    } catch (err) {
      toastError(errorMessage(err, 'Could not delete this goal.'));
    } finally {
      setDeleteBusy(false);
    }
  };

  const totalSaved = goals.reduce((sum, g) => sum + (Number(g.current_amount) || 0), 0);
  const totalTarget = goals.reduce((sum, g) => sum + (Number(g.target_amount) || 0), 0);

  return (
    <>
      <PageHeader
        title="Savings goals"
        subtitle={
          goals.length
            ? `${formatINR(totalSaved)} saved towards ${formatINR(totalTarget)} across ${goals.length} goal${goals.length === 1 ? '' : 's'}.`
            : 'Set a target and track your progress towards it.'
        }
        action={
          <button
            type="button"
            className="btn-primary"
            onClick={() => {
              setEditing(null);
              setFormOpen(true);
            }}
          >
            <PlusIcon className="h-4 w-4" /> New goal
          </button>
        }
      />

      {error && !loading ? (
        <ErrorState message={error} onRetry={load} />
      ) : loading && goals.length === 0 ? (
        <div className="stagger grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-64" />
          ))}
        </div>
      ) : goals.length === 0 ? (
        <div className="card">
          <EmptyState
            title="No savings goals yet"
            message="Create your first goal — a new laptop, a trip, or an emergency fund — and see exactly how much to save each month."
            action={
              <button
                type="button"
                className="btn-primary"
                onClick={() => {
                  setEditing(null);
                  setFormOpen(true);
                }}
              >
                <PlusIcon className="h-4 w-4" /> Create a goal
              </button>
            }
          />
        </div>
      ) : (
        <div className={`grid gap-4 sm:grid-cols-2 xl:grid-cols-3 ${loading ? 'opacity-60 transition-opacity' : 'transition-opacity'}`}>
          {goals.map((goal) => (
            <GoalCard
              key={goal.id}
              goal={goal}
              onContribute={setContributing}
              onEdit={(g) => {
                setEditing(g);
                setFormOpen(true);
              }}
              onDelete={setDeleting}
            />
          ))}
        </div>
      )}

      <Modal open={formOpen} title={editing ? 'Edit goal' : 'New goal'} onClose={() => setFormOpen(false)}>
        {formOpen && (
          <GoalForm
            key={editing?.id ?? 'new'}
            initial={editing}
            onSubmit={handleSubmit}
            onCancel={() => setFormOpen(false)}
          />
        )}
      </Modal>

      <Modal open={Boolean(contributing)} title="Add money to goal" onClose={() => setContributing(null)}>
        {contributing && (
          <ContributionForm goal={contributing} onSubmit={handleContribute} onCancel={() => setContributing(null)} />
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete goal?"
        message={
          deleting
            ? `This will permanently delete "${deleting.title}" and its contribution history. This cannot be undone.`
            : ''
        }
        busy={deleteBusy}
        onConfirm={handleDelete}
        onClose={() => setDeleting(null)}
      />
    </>
  );
}
