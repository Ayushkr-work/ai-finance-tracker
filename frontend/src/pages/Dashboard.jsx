import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import client from '../api/client';
import { CategoryDonut, TrendChart } from '../components/Charts';
import GoalCard from '../components/GoalCard';
import { AlertIcon, ArrowRightIcon, PlusIcon } from '../components/Icons';
import { PageHeader } from '../components/Layout';
import { Modal } from '../components/Modal';
import { EmptyState, ErrorState, Skeleton, StatCardSkeleton } from '../components/States';
import StatCard from '../components/StatCard';
import TransactionForm from '../components/TransactionForm';
import TransactionRow from '../components/TransactionRow';
import QuickAdd from '../components/QuickAdd';
import SpendHeatmap from '../components/SpendHeatmap';
import { AffordabilityCard, AnomalyAlerts, MoneyStoryCard } from '../components/Insights';
import ReceiptScan from '../components/ReceiptScan';
import { budgetState } from '../components/BudgetBar';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { currentMonth, errorMessage, formatDate, formatINR, monthLabel } from '../utils/format';
import { paymentLabel } from '../utils/payment';

export default function Dashboard() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [month, setMonth] = useState(currentMonth());
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [addOpen, setAddOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await client.get('/dashboard/summary', { params: { month } });
      setSummary(data);
    } catch (err) {
      setError(errorMessage(err, 'Could not load your dashboard.'));
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const refresh = () => load();
    window.addEventListener('aft:transaction-added', refresh);
    return () => window.removeEventListener('aft:transaction-added', refresh);
  }, [load]);

  const handleAdd = async (payload) => {
    await client.post('/transactions', payload);
    setAddOpen(false);
    toast('Transaction added.');
    load();
  };

  const firstName = (user?.name || '').split(' ')[0];
  const warnings = (summary?.budgets || []).filter((b) => budgetState(b) !== 'ok');
  const savingsRate = summary?.savings_rate_percent != null ? Number(summary.savings_rate_percent) : null;

  // Month-over-month deltas from the trend series (last row = selected month).
  const trend = summary?.monthly_trend || [];
  const deltaFor = (key) => {
    if (trend.length < 2) return null;
    const current = Number(trend[trend.length - 1]?.[key]) || 0;
    const previous = Number(trend[trend.length - 2]?.[key]) || 0;
    if (!previous) return null;
    return ((current - previous) / previous) * 100;
  };
  const spentDelta = deltaFor('expense');
  const incomeDelta = deltaFor('income');

  return (
    <>
      <PageHeader
        title={firstName ? `Hello, ${firstName}` : 'Dashboard'}
        subtitle={`Your money at a glance for ${monthLabel(month)}.`}
        action={
          <div className="flex flex-wrap items-center gap-3">
            <div>
              <label className="sr-only" htmlFor="dashboard-month">Summary month</label>
              <input
                id="dashboard-month"
                type="month"
                className="input w-auto"
                value={month}
                onChange={(e) => e.target.value && setMonth(e.target.value)}
              />
            </div>
            <ReceiptScan onAdded={load} />
            <button type="button" className="btn-primary" onClick={() => setAddOpen(true)}>
              <PlusIcon className="h-4 w-4" /> Add transaction
            </button>
          </div>
        }
      />

      {error && !loading ? (
        <ErrorState message={error} onRetry={load} />
      ) : loading && !summary ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
            {Array.from({ length: 5 }).map((_, i) => (
              <StatCardSkeleton key={i} />
            ))}
          </div>
          <div className="mt-4 grid gap-4 lg:grid-cols-3">
            <Skeleton className="h-80 lg:col-span-2" />
            <Skeleton className="h-80" />
          </div>
          <Skeleton className="mt-4 h-64" />
        </>
      ) : summary ? (
        <div className={loading ? 'opacity-60 transition-opacity' : 'transition-opacity'}>
          <section className="stagger grid gap-4 sm:grid-cols-2 xl:grid-cols-5" aria-label="Key figures">
            <StatCard
              label={`Spent in ${monthLabel(month)}`}
              value={formatINR(summary.spent_this_month)}
              amount={summary.spent_this_month}
              delta={spentDelta != null ? { percent: spentDelta, goodWhenDown: true, label: 'vs last month' } : undefined}
            />
            <StatCard
              label="Income this month"
              value={formatINR(summary.income_this_month)}
              amount={summary.income_this_month}
              tone="positive"
              delta={incomeDelta != null ? { percent: incomeDelta, label: 'vs last month' } : undefined}
            />
            <StatCard
              label="Savings this month"
              value={formatINR(summary.savings)}
              amount={summary.savings}
              sub={savingsRate != null ? `${Math.round(savingsRate)}% of income saved` : undefined}
              tone={Number(summary.savings) >= 0 ? 'positive' : 'negative'}
            />
            <StatCard
              label="Budget left"
              value={formatINR(summary.budget_left)}
              amount={summary.budget_left}
              sub={Number(summary.total_budget) > 0 ? `of ${formatINR(summary.total_budget)} budgeted` : 'No budgets set yet'}
              tone={Number(summary.budget_left) < 0 ? 'negative' : 'default'}
            />
            <StatCard label="Spent this year" value={formatINR(summary.spent_this_year)} amount={summary.spent_this_year} />
          </section>

          <div className="animate-rise mt-4">
            <QuickAdd onAdded={load} />
          </div>

          <AnomalyAlerts />

          {warnings.length > 0 && (
            <section className="animate-rise mt-4 rounded-2xl border border-warning/30 bg-warning-soft p-5" aria-label="Budget warnings">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-warning">
                <AlertIcon className="h-4 w-4" /> Budget warnings
              </h2>
              <ul className="mt-2 space-y-1 text-sm text-ink">
                {warnings.map((b) => (
                  <li key={b.id ?? b.category_id}>
                    <span className="font-medium">{b.category_name}</span> — {formatINR(b.spent)} of{' '}
                    {formatINR(b.monthly_limit)} ({Math.round(Number(b.percent) || 0)}%)
                    {budgetState(b) === 'overspent' ? ', over the limit.' : ', close to the limit.'}
                  </li>
                ))}
              </ul>
              <Link to="/budgets" className="link-arrow mt-3">
                Review budgets <ArrowRightIcon className="h-4 w-4" />
              </Link>
            </section>
          )}

          <section className="stagger mt-4 grid gap-4 lg:grid-cols-3">
            <div className="card p-5 lg:col-span-2">
              <h2 className="mb-4 text-base font-semibold text-ink">Income vs spending</h2>
              <TrendChart data={summary.monthly_trend} />
            </div>
            <div className="card p-5">
              <h2 className="mb-4 text-base font-semibold text-ink">Spending by category</h2>
              <CategoryDonut data={summary.category_breakdown} />
            </div>
          </section>

          <section className="mt-4 grid gap-4 lg:grid-cols-3">
            <div className="lg:col-span-2"><MoneyStoryCard month={month} /></div>
            <AffordabilityCard />
          </section>

          <section className="mt-4 grid gap-4 lg:grid-cols-3">
            <div className="card lg:col-span-2">
              <div className="flex items-center justify-between px-5 pb-1 pt-5">
                <h2 className="text-base font-semibold text-ink">Recent transactions</h2>
                <Link to="/transactions" className="link-arrow">View all <ArrowRightIcon className="h-4 w-4" /></Link>
              </div>
              {(summary.recent_transactions || []).length ? (
                <ul className="divide-y divide-[var(--border)]">
                  {summary.recent_transactions.map((t) => (
                    <TransactionRow key={t.id} transaction={t} />
                  ))}
                </ul>
              ) : (
                <EmptyState
                  title="No transactions yet"
                  message="Add your first income or expense and it will show up here."
                  action={
                    <button type="button" className="btn-primary" onClick={() => setAddOpen(true)}>
                      <PlusIcon className="h-4 w-4" /> Add transaction
                    </button>
                  }
                />
              )}
            </div>

            <div>
              <div className="mb-3 flex items-center justify-between px-1">
                <h2 className="text-base font-semibold text-ink">Savings goals</h2>
                <Link to="/goals" className="link-arrow">View all <ArrowRightIcon className="h-4 w-4" /></Link>
              </div>
              {(summary.goals || []).length ? (
                <div className="space-y-4">
                  {summary.goals.slice(0, 3).map((goal) => (
                    <GoalCard key={goal.id} goal={goal} />
                  ))}
                </div>
              ) : (
                <div className="card">
                  <EmptyState
                    title="No goals yet"
                    message="Set a target — a laptop, a trip, an emergency fund — and track your progress."
                    action={<Link to="/goals" className="btn-primary">Create a goal</Link>}
                  />
                </div>
              )}
            </div>
          </section>

          <section className="mt-4 grid gap-4 lg:grid-cols-3">
            <div className="card p-5 lg:col-span-2">
              <h2 className="mb-4 text-base font-semibold text-ink">No-spend streak</h2>
              <SpendHeatmap days={summary.spend_heatmap || []} streak={summary.no_spend_streak || 0} />
            </div>
            <div className="card p-5">
              <h2 className="mb-4 text-base font-semibold text-ink">How you paid</h2>
              {(summary.payment_breakdown || []).length ? (
                <ul className="space-y-3.5">
                  {summary.payment_breakdown.map((p) => (
                    <li key={p.method}>
                      <div className="flex items-baseline justify-between gap-2 text-sm">
                        <span className="font-medium text-ink">{paymentLabel(p.method)}</span>
                        <span className="tnum text-muted">
                          {formatINR(p.amount)} · {Math.round(p.percent)}%
                        </span>
                      </div>
                      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-2">
                        <div
                          className="progress-fill h-full rounded-full bg-accent"
                          style={{ width: `${Math.min(100, p.percent)}%` }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted">No spending this month yet.</p>
              )}
            </div>
          </section>

          <section className="mt-4 grid gap-4 lg:grid-cols-3">
            <div className="card p-5 lg:col-span-2">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-base font-semibold text-ink">Wallets</h2>
                <Link to="/money" className="link-arrow">Manage <ArrowRightIcon className="h-4 w-4" /></Link>
              </div>
              {(summary.wallets || []).length ? (
                <div className="grid gap-3 sm:grid-cols-3">
                  {summary.wallets.map((w) => (
                    <div key={w.id} className="rounded-xl border border-border bg-surface-2 px-4 py-3.5">
                      <p className="truncate text-sm font-medium text-ink">{w.name}</p>
                      <p className={`tnum mt-1 text-lg font-bold ${w.balance < 0 ? 'text-negative' : 'text-ink'}`}>
                        {formatINR(w.balance)}
                      </p>
                      <p className="text-xs capitalize text-muted">{w.type}{w.is_default ? ' · default' : ''}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted">
                  No wallets yet. <Link to="/money" className="link-arrow">Add one <ArrowRightIcon className="h-4 w-4" /></Link>
                </p>
              )}
              {Number(summary.splits_owed_to_you) > 0 && (
                <p className="mt-4 border-t border-border pt-3 text-sm text-ink">
                  Friends owe you <span className="tnum font-semibold">{formatINR(summary.splits_owed_to_you)}</span> from split bills.
                </p>
              )}
            </div>
            <div className="card p-5">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-base font-semibold text-ink">Upcoming recurring</h2>
                <Link to="/money" className="link-arrow">View all <ArrowRightIcon className="h-4 w-4" /></Link>
              </div>
              {(summary.upcoming_recurring || []).length ? (
                <ul className="space-y-3">
                  {summary.upcoming_recurring.map((r) => (
                    <li key={r.id} className="flex items-baseline justify-between gap-2 text-sm">
                      <span className="min-w-0">
                        <span className="block truncate font-medium text-ink">{r.name}</span>
                        <span className="block text-xs text-muted">
                          {formatDate(r.next_due_date)} · {r.frequency}
                        </span>
                      </span>
                      <span className="tnum shrink-0 font-semibold text-ink">{formatINR(r.amount)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted">No recurring expenses set up yet.</p>
              )}
            </div>
          </section>
        </div>
      ) : null}

      <Modal open={addOpen} title="Add transaction" onClose={() => setAddOpen(false)}>
        {addOpen && <TransactionForm onSubmit={handleAdd} onCancel={() => setAddOpen(false)} />}
      </Modal>
    </>
  );
}
