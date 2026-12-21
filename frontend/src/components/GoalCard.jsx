import { clampPercent, formatDate, formatINR } from '../utils/format';
import { useEffect, useState } from 'react';
import { refineColor } from '../utils/palette';
import { PencilIcon, PlusIcon, TrashIcon } from './Icons';

const STATUS_STYLES = {
  completed: 'border-positive/30 bg-positive-soft text-positive',
  on_track: 'border-accent/30 bg-accent-soft text-accent',
  behind: 'border-warning/30 bg-warning-soft text-warning',
  overdue: 'border-negative/30 bg-negative-soft text-negative',
};

const STATUS_LABELS = {
  completed: 'Completed',
  on_track: 'On track',
  behind: 'Behind',
  overdue: 'Overdue',
};

export function GoalStatusBadge({ status }) {
  if (!status) return null;
  const key = String(status).toLowerCase();
  return (
    <span className={`inline-flex shrink-0 items-center rounded-full border px-2.5 py-1 text-xs font-semibold ${STATUS_STYLES[key] || 'border-border bg-surface-2 text-muted'}`}>
      {STATUS_LABELS[key] || String(status).replace(/_/g, ' ')}
    </span>
  );
}

export default function GoalCard({ goal, onEdit, onDelete, onContribute }) {
  const target = Number(goal.target_amount) || 0;
  const current = Number(goal.current_amount) || 0;
  const percent =
    goal.progress_percent != null
      ? clampPercent(goal.progress_percent)
      : target > 0
        ? clampPercent((current / target) * 100)
        : 0;
  const remaining = Math.max(target - current, 0);
  const color = refineColor(goal.color);
  const [barWidth, setBarWidth] = useState(0);
  useEffect(() => {
    const id = requestAnimationFrame(() => setBarWidth(percent));
    return () => cancelAnimationFrame(id);
  }, [percent]);

  return (
    <article className="card card-hover flex flex-col p-5">
      <div className="flex items-start justify-between gap-3">
        <h3 className="min-w-0 truncate text-base font-semibold text-ink" title={goal.title}>{goal.title}</h3>
        <GoalStatusBadge status={goal.status} />
      </div>

      <p className="tnum mt-3 text-2xl font-bold tracking-tight text-ink">
        {formatINR(current)}
        <span className="ml-2 text-sm font-medium text-muted">of {formatINR(target)}</span>
      </p>

      <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuenow={Math.round(percent)} aria-valuemin="0" aria-valuemax="100" aria-label={`${goal.title} progress`}>
        <div className="progress-fill h-full rounded-full" style={{ width: `${barWidth}%`, background: color }} />
      </div>
      <div className="mt-2 flex items-center justify-between text-sm text-muted">
        <span className="tnum">{Math.round(percent)}% saved</span>
        <span>{remaining > 0 ? `${formatINR(remaining)} to go` : 'Target reached'}</span>
      </div>

      <dl className="mt-4 space-y-1.5 border-t border-border pt-4 text-sm">
        {goal.target_date && (
          <div className="flex justify-between gap-4">
            <dt className="text-muted">Target date</dt>
            <dd className="tnum font-medium text-ink">{formatDate(goal.target_date)}</dd>
          </div>
        )}
        {goal.required_monthly_saving != null && remaining > 0 && (
          <div className="flex justify-between gap-4">
            <dt className="text-muted">Save per month</dt>
            <dd className="tnum font-medium text-ink">{formatINR(goal.required_monthly_saving)}</dd>
          </div>
        )}
      </dl>

      {(onContribute || onEdit || onDelete) && (
        <div className="mt-5 flex items-center gap-2 pt-1">
          {onContribute && remaining > 0 && (
            <button type="button" className="btn-primary flex-1 px-3 py-2" onClick={() => onContribute(goal)}>
              <PlusIcon className="h-4 w-4" /> Add money
            </button>
          )}
          {onEdit && (
            <button type="button" className="icon-btn" onClick={() => onEdit(goal)} aria-label={`Edit ${goal.title}`}>
              <PencilIcon className="h-4 w-4" />
            </button>
          )}
          {onDelete && (
            <button type="button" className="icon-btn hover:text-negative" onClick={() => onDelete(goal)} aria-label={`Delete ${goal.title}`}>
              <TrashIcon className="h-4 w-4" />
            </button>
          )}
        </div>
      )}
    </article>
  );
}
