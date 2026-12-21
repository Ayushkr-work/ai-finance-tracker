import { useCallback, useEffect, useState } from 'react';
import client from '../api/client';
import { AwardIcon, CheckIcon, PencilIcon, PlusIcon, RepeatIcon, TrashIcon, UsersIcon, WalletIcon } from '../components/Icons';
import { ChallengesBadges } from '../components/Insights';
import { PageHeader } from '../components/Layout';
import { ConfirmDialog, Modal } from '../components/Modal';
import { EmptyState, ErrorState, ListSkeleton } from '../components/States';
import { useToast } from '../context/ToastContext';
import { errorMessage, formatDate, formatINR, today } from '../utils/format';
import { PAYMENT_METHODS, paymentLabel } from '../utils/payment';

const WALLET_TYPES = [
  { value: 'bank', label: 'Bank account' },
  { value: 'upi', label: 'UPI wallet' },
  { value: 'cash', label: 'Cash' },
  { value: 'card', label: 'Card' },
];

function SectionHeader({ Icon, title, subtitle, action }) {
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-3 px-1">
      <div className="flex items-center gap-2.5">
        <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-accent-soft text-accent" aria-hidden="true">
          <Icon className="h-5 w-5" />
        </span>
        <span className="leading-tight">
          <h2 className="text-base font-semibold text-ink">{title}</h2>
          {subtitle && <p className="text-xs text-muted">{subtitle}</p>}
        </span>
      </div>
      {action}
    </div>
  );
}

export default function Money() {
  const { toast, toastError } = useToast();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [wallets, setWallets] = useState([]);
  const [totalBalance, setTotalBalance] = useState(0);
  const [recurring, setRecurring] = useState([]);
  const [splits, setSplits] = useState([]);
  const [balances, setBalances] = useState([]);
  const [categories, setCategories] = useState([]);

  const [walletModal, setWalletModal] = useState(null); // {} new | wallet edit
  const [recurringModal, setRecurringModal] = useState(null);
  const [splitModal, setSplitModal] = useState(false);
  const [deleting, setDeleting] = useState(null); // {kind, item}

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [w, r, s, c] = await Promise.all([
        client.get('/wallets'),
        client.get('/recurring'),
        client.get('/splits'),
        client.get('/categories'),
      ]);
      setWallets(w.data.wallets || []);
      setTotalBalance(w.data.total_balance || 0);
      setRecurring(r.data.recurring || []);
      setSplits(s.data.splits || []);
      setBalances(s.data.balances || []);
      setCategories(c.data.categories || []);
    } catch (err) {
      setError(errorMessage(err, 'Could not load your money page.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleDelete = async () => {
    if (!deleting) return;
    try {
      const path = { wallet: '/wallets', recurring: '/recurring', split: '/splits' }[deleting.kind];
      await client.delete(`${path}/${deleting.item.id}`);
      toast('Deleted.');
      setDeleting(null);
      load();
    } catch (err) {
      toastError(errorMessage(err, 'Could not delete.'));
    }
  };

  const runRecurring = async (item) => {
    try {
      await client.post(`/recurring/${item.id}/run`);
      toast(`Added ${item.name} (${formatINR(item.amount)}).`);
      load();
    } catch (err) {
      toastError(errorMessage(err, 'Could not add that expense.'));
    }
  };

  const toggleSettled = async (split, participant) => {
    try {
      await client.put(`/splits/${split.id}/participants/${participant.id}`, {
        settled: !participant.settled,
      });
      toast(participant.settled ? 'Marked as pending again.' : `${participant.name} settled up.`);
      load();
    } catch (err) {
      toastError(errorMessage(err, 'Could not update settlement.'));
    }
  };

  if (error && !loading) return <ErrorState message={error} onRetry={load} />;

  return (
    <>
      <PageHeader
        title="Money"
        subtitle="Wallets, recurring expenses, split bills, challenges and badges."
      />

      {loading && wallets.length === 0 ? (
        <ListSkeleton rows={6} />
      ) : (
        <div className="space-y-10">
          {/* ---------- Wallets ---------- */}
          <section aria-label="Wallets">
            <SectionHeader
              Icon={WalletIcon}
              title="Wallets"
              subtitle={`Total balance ${formatINR(totalBalance)}`}
              action={(
                <button type="button" className="btn-primary" onClick={() => setWalletModal({})}>
                  <PlusIcon className="h-4 w-4" /> Add wallet
                </button>
              )}
            />
            {wallets.length ? (
              <div className="stagger grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {wallets.map((w) => (
                  <div key={w.id} className="card card-hover p-5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-ink">{w.name}</p>
                        <p className="text-xs capitalize text-muted">
                          {WALLET_TYPES.find((t) => t.value === w.type)?.label || w.type}
                          {w.is_default ? ' · Default' : ''}
                        </p>
                      </div>
                      <div className="flex gap-1.5">
                        <button type="button" className="icon-btn h-8 w-8" onClick={() => setWalletModal(w)} aria-label={`Edit ${w.name}`}>
                          <PencilIcon className="h-4 w-4" />
                        </button>
                        <button type="button" className="icon-btn h-8 w-8 hover:text-negative" onClick={() => setDeleting({ kind: 'wallet', item: w })} aria-label={`Delete ${w.name}`}>
                          <TrashIcon className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                    <p className={`tnum mt-4 text-2xl font-bold tracking-tight ${w.balance < 0 ? 'text-negative' : 'text-ink'}`}>
                      {formatINR(w.balance)}
                    </p>
                    <p className="mt-1 text-xs text-muted">{w.transaction_count} transactions</p>
                  </div>
                ))}
              </div>
            ) : (
              <div className="card">
                <EmptyState
                  title="No wallets yet"
                  message="Add your bank account, UPI wallet or cash to track balances separately."
                  action={<button type="button" className="btn-primary" onClick={() => setWalletModal({})}>Add wallet</button>}
                />
              </div>
            )}
          </section>

          {/* ---------- Recurring ---------- */}
          <section aria-label="Recurring expenses">
            <SectionHeader
              Icon={RepeatIcon}
              title="Recurring expenses"
              subtitle="Rent, subscriptions and bills — auto-added when due"
              action={(
                <button type="button" className="btn-primary" onClick={() => setRecurringModal({})}>
                  <PlusIcon className="h-4 w-4" /> Add recurring
                </button>
              )}
            />
            {recurring.length ? (
              <div className="card divide-y divide-[var(--border)]">
                {recurring.map((r) => {
                  const overdue = r.is_active && r.next_due_date < today();
                  return (
                    <div key={r.id} className="flex flex-wrap items-center gap-3 px-5 py-4 transition-colors hover:bg-surface-2">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-ink">
                          {r.name}
                          {!r.is_active && <span className="ml-2 rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-semibold text-muted">Paused</span>}
                        </p>
                        <p className={`mt-0.5 text-xs ${overdue ? 'font-semibold text-negative' : 'text-muted'}`}>
                          {r.frequency === 'weekly' ? 'Weekly' : 'Monthly'} · next due {formatDate(r.next_due_date)}
                          {r.category_name ? ` · ${r.category_name}` : ''}
                          {r.wallet_name ? ` · ${r.wallet_name}` : ''}
                          {r.auto_add ? ' · auto-add on' : ' · manual'}
                        </p>
                      </div>
                      <p className="tnum shrink-0 text-sm font-semibold text-ink">{formatINR(r.amount)}</p>
                      <div className="flex shrink-0 gap-1.5">
                        {r.is_active && (
                          <button type="button" className="btn-secondary px-3 py-1.5 text-[13px]" onClick={() => runRecurring(r)}>
                            Add now
                          </button>
                        )}
                        <button type="button" className="icon-btn h-8 w-8" onClick={() => setRecurringModal(r)} aria-label={`Edit ${r.name}`}>
                          <PencilIcon className="h-4 w-4" />
                        </button>
                        <button type="button" className="icon-btn h-8 w-8 hover:text-negative" onClick={() => setDeleting({ kind: 'recurring', item: r })} aria-label={`Delete ${r.name}`}>
                          <TrashIcon className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="card">
                <EmptyState
                  title="No recurring expenses"
                  message="Add rent or a subscription once — it will be added automatically every month."
                  action={<button type="button" className="btn-primary" onClick={() => setRecurringModal({})}>Add recurring</button>}
                />
              </div>
            )}
          </section>

          {/* ---------- Splits ---------- */}
          <section aria-label="Split expenses">
            <SectionHeader
              Icon={UsersIcon}
              title="Split expenses"
              subtitle={balances.length
                ? balances.map((b) => `${b.name} owes ${formatINR(b.owed)}`).join(' · ')
                : 'Track who owes you what'}
              action={(
                <button type="button" className="btn-primary" onClick={() => setSplitModal(true)}>
                  <PlusIcon className="h-4 w-4" /> Split a bill
                </button>
              )}
            />
            {splits.length ? (
              <div className="stagger grid gap-4 lg:grid-cols-2">
                {splits.map((s) => (
                  <div key={s.id} className="card p-5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-ink">{s.title}</p>
                        <p className="text-xs text-muted">
                          {formatDate(s.split_date)} · total {formatINR(s.total_amount)} · your share {formatINR(s.your_share)}
                        </p>
                      </div>
                      <button type="button" className="icon-btn h-8 w-8 hover:text-negative" onClick={() => setDeleting({ kind: 'split', item: s })} aria-label={`Delete ${s.title}`}>
                        <TrashIcon className="h-4 w-4" />
                      </button>
                    </div>
                    <ul className="mt-4 space-y-2">
                      {s.participants.map((p) => (
                        <li key={p.id} className="flex items-center gap-3">
                          <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${p.settled ? 'bg-positive-soft text-positive' : 'bg-warning-soft text-warning'}`} aria-hidden="true">
                            {p.name.slice(0, 1).toUpperCase()}
                          </span>
                          <span className={`min-w-0 flex-1 truncate text-sm ${p.settled ? 'text-muted line-through' : 'text-ink'}`}>
                            {p.name} · <span className="tnum font-medium">{formatINR(p.share_amount)}</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => toggleSettled(s, p)}
                            className={p.settled ? 'btn-secondary px-3 py-1.5 text-[13px]' : 'btn-primary px-3 py-1.5 text-[13px]'}
                          >
                            {p.settled ? 'Undo' : <><CheckIcon className="h-3.5 w-3.5" /> Settled</>}
                          </button>
                        </li>
                      ))}
                    </ul>
                    {s.owed_to_you > 0 && (
                      <p className="mt-4 border-t border-border pt-3 text-sm text-ink">
                        Still owed to you: <span className="tnum font-semibold">{formatINR(s.owed_to_you)}</span>
                      </p>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="card">
                <EmptyState
                  title="No split bills yet"
                  message="Paid for dinner with friends? Split it here and track who still owes you."
                  action={<button type="button" className="btn-primary" onClick={() => setSplitModal(true)}>Split a bill</button>}
                />
              </div>
            )}
          </section>
          {/* ---------- Challenges & badges (Phase 3) ---------- */}
          <section aria-label="Savings challenges and badges">
            <SectionHeader
              Icon={AwardIcon}
              title="Savings challenges & badges"
              subtitle="Small monthly goals, tracked automatically from your data"
            />
            <ChallengesBadges />
          </section>

        </div>
      )}

      <Modal open={Boolean(walletModal)} title={walletModal?.id ? 'Edit wallet' : 'Add wallet'} onClose={() => setWalletModal(null)}>
        {walletModal && (
          <WalletForm
            key={walletModal.id ?? 'new'}
            initial={walletModal.id ? walletModal : null}
            onDone={() => { setWalletModal(null); load(); }}
            onCancel={() => setWalletModal(null)}
          />
        )}
      </Modal>

      <Modal open={Boolean(recurringModal)} title={recurringModal?.id ? 'Edit recurring expense' : 'Add recurring expense'} onClose={() => setRecurringModal(null)}>
        {recurringModal && (
          <RecurringForm
            key={recurringModal.id ?? 'new'}
            initial={recurringModal.id ? recurringModal : null}
            categories={categories}
            wallets={wallets}
            onDone={() => { setRecurringModal(null); load(); }}
            onCancel={() => setRecurringModal(null)}
          />
        )}
      </Modal>

      <Modal open={splitModal} title="Split a bill" onClose={() => setSplitModal(false)}>
        {splitModal && (
          <SplitForm
            onDone={() => { setSplitModal(false); load(); }}
            onCancel={() => setSplitModal(false)}
          />
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete this?"
        message={deleting
          ? deleting.kind === 'wallet'
            ? `"${deleting.item.name}" will be deleted. Its transactions stay, just without a wallet.`
            : `"${deleting.item.name || deleting.item.title}" will be permanently deleted.`
          : ''}
        onConfirm={handleDelete}
        onClose={() => setDeleting(null)}
      />
    </>
  );
}

function FormShell({ error, busy, submitLabel, onSubmit, onCancel, children }) {
  return (
    <form onSubmit={onSubmit} noValidate>
      <div className="space-y-4">{children}</div>
      {error && (
        <p className="mt-4 rounded-[10px] border border-negative/30 bg-negative-soft px-3 py-2.5 text-sm text-negative" role="alert">{error}</p>
      )}
      <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <button type="button" className="btn-secondary" onClick={onCancel} disabled={busy}>Cancel</button>
        <button type="submit" className="btn-primary" disabled={busy}>{busy ? 'Saving…' : submitLabel}</button>
      </div>
    </form>
  );
}

function WalletForm({ initial, onDone, onCancel }) {
  const { toast } = useToast();
  const [name, setName] = useState(initial?.name || '');
  const [type, setType] = useState(initial?.type || 'bank');
  const [opening, setOpening] = useState(initial ? String(initial.opening_balance ?? 0) : '');
  const [isDefault, setIsDefault] = useState(Boolean(initial?.is_default));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!name.trim()) { setError('Give the wallet a name.'); return; }
    setBusy(true);
    try {
      const payload = {
        name: name.trim(), type,
        opening_balance: Number(opening) || 0, is_default: isDefault,
      };
      if (initial) await client.put(`/wallets/${initial.id}`, payload);
      else await client.post('/wallets', payload);
      toast(initial ? 'Wallet updated.' : 'Wallet added.');
      onDone();
    } catch (err) {
      setError(errorMessage(err, 'Could not save this wallet.'));
    } finally { setBusy(false); }
  };

  return (
    <FormShell error={error} busy={busy} submitLabel={initial ? 'Save changes' : 'Add wallet'} onSubmit={submit} onCancel={onCancel}>
      <div>
        <label className="label" htmlFor="wallet-name">Name</label>
        <input id="wallet-name" className="input" placeholder="e.g. HDFC Bank, UPI Wallet, Cash" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="label" htmlFor="wallet-type">Type</label>
          <select id="wallet-type" className="input" value={type} onChange={(e) => setType(e.target.value)}>
            {WALLET_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="wallet-opening">Opening balance (₹)</label>
          <input id="wallet-opening" className="input" type="number" step="0.01" placeholder="0" value={opening} onChange={(e) => setOpening(e.target.value)} />
        </div>
      </div>
      <label className="flex items-center gap-2.5 text-sm text-ink">
        <input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={isDefault} onChange={(e) => setIsDefault(e.target.checked)} />
        Default wallet for new transactions
      </label>
    </FormShell>
  );
}

function RecurringForm({ initial, categories, wallets, onDone, onCancel }) {
  const { toast } = useToast();
  const [name, setName] = useState(initial?.name || '');
  const [amount, setAmount] = useState(initial ? String(initial.amount) : '');
  const [categoryId, setCategoryId] = useState(initial?.category_id ? String(initial.category_id) : '');
  const [walletId, setWalletId] = useState(initial?.wallet_id ? String(initial.wallet_id) : '');
  const [method, setMethod] = useState(initial?.payment_method || 'upi');
  const [frequency, setFrequency] = useState(initial?.frequency || 'monthly');
  const [dueDate, setDueDate] = useState(initial?.next_due_date || today());
  const [autoAdd, setAutoAdd] = useState(initial ? Boolean(initial.auto_add) : true);
  const [isActive, setIsActive] = useState(initial ? Boolean(initial.is_active) : true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const expenseCategories = categories.filter((c) => !c.type || c.type === 'expense' || c.type === 'both');

  const submit = async (e) => {
    e.preventDefault();
    if (!name.trim()) { setError('Give it a name, e.g. House rent.'); return; }
    if (!(Number(amount) > 0)) { setError('Enter an amount greater than ₹0.'); return; }
    if (!dueDate) { setError('Choose the next due date.'); return; }
    setBusy(true);
    try {
      const payload = {
        name: name.trim(), amount: Number(amount),
        category_id: categoryId ? Number(categoryId) : null,
        wallet_id: walletId ? Number(walletId) : null,
        payment_method: method, frequency, next_due_date: dueDate,
        auto_add: autoAdd, is_active: isActive,
      };
      if (initial) await client.put(`/recurring/${initial.id}`, payload);
      else await client.post('/recurring', payload);
      toast(initial ? 'Recurring expense updated.' : 'Recurring expense added.');
      onDone();
    } catch (err) {
      setError(errorMessage(err, 'Could not save this recurring expense.'));
    } finally { setBusy(false); }
  };

  return (
    <FormShell error={error} busy={busy} submitLabel={initial ? 'Save changes' : 'Add recurring'} onSubmit={submit} onCancel={onCancel}>
      <div>
        <label className="label" htmlFor="rec-name">Name</label>
        <input id="rec-name" className="input" placeholder="e.g. House rent, Netflix" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="label" htmlFor="rec-amount">Amount (₹)</label>
          <input id="rec-amount" className="input" type="number" min="0" step="0.01" placeholder="e.g. 18000" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="rec-frequency">Frequency</label>
          <select id="rec-frequency" className="input" value={frequency} onChange={(e) => setFrequency(e.target.value)}>
            <option value="monthly">Monthly</option>
            <option value="weekly">Weekly</option>
          </select>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="label" htmlFor="rec-due">Next due date</label>
          <input id="rec-due" className="input" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="rec-category">Category</label>
          <select id="rec-category" className="input" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">Select a category</option>
            {expenseCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="label" htmlFor="rec-wallet">Wallet</label>
          <select id="rec-wallet" className="input" value={walletId} onChange={(e) => setWalletId(e.target.value)}>
            <option value="">No wallet</option>
            {wallets.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="rec-method">Payment method</label>
          <select id="rec-method" className="input" value={method} onChange={(e) => setMethod(e.target.value)}>
            {PAYMENT_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
          </select>
        </div>
      </div>
      <div className="space-y-2.5">
        <label className="flex items-center gap-2.5 text-sm text-ink">
          <input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={autoAdd} onChange={(e) => setAutoAdd(e.target.checked)} />
          Auto-add as a transaction when due
        </label>
        {initial && (
          <label className="flex items-center gap-2.5 text-sm text-ink">
            <input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
            Active
          </label>
        )}
      </div>
    </FormShell>
  );
}

function SplitForm({ onDone, onCancel }) {
  const { toast } = useToast();
  const [title, setTitle] = useState('');
  const [total, setTotal] = useState('');
  const [date, setDate] = useState(today());
  const [names, setNames] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const people = names.split(',').map((n) => n.trim()).filter(Boolean);
  const each = people.length && Number(total) > 0
    ? Math.floor((Number(total) / (people.length + 1)) * 100) / 100
    : null;

  const submit = async (e) => {
    e.preventDefault();
    if (!title.trim()) { setError('Give the bill a title, e.g. Dinner with friends.'); return; }
    if (!(Number(total) > 0)) { setError('Enter the total bill amount.'); return; }
    if (!people.length) { setError('Add at least one person, separated by commas.'); return; }
    setBusy(true);
    try {
      await client.post('/splits', {
        title: title.trim(), total_amount: Number(total), split_date: date,
        participants: people.map((name) => ({ name })),
      });
      toast('Bill split — settle up from the Money page.');
      onDone();
    } catch (err) {
      setError(errorMessage(err, 'Could not split this bill.'));
    } finally { setBusy(false); }
  };

  return (
    <FormShell error={error} busy={busy} submitLabel="Split bill" onSubmit={submit} onCancel={onCancel}>
      <div>
        <label className="label" htmlFor="split-title">What was it for?</label>
        <input id="split-title" className="input" placeholder="e.g. Dinner with friends" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus />
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="label" htmlFor="split-total">Total you paid (₹)</label>
          <input id="split-total" className="input" type="number" min="0" step="0.01" placeholder="e.g. 2400" value={total} onChange={(e) => setTotal(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="split-date">Date</label>
          <input id="split-date" className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
      </div>
      <div>
        <label className="label" htmlFor="split-names">Split with (comma-separated)</label>
        <input id="split-names" className="input" placeholder="e.g. Rahul, Priya" value={names} onChange={(e) => setNames(e.target.value)} />
        {each != null && (
          <p className="mt-2 text-sm text-muted">
            Equal split: each person owes you <span className="tnum font-semibold text-ink">{formatINR(each)}</span>
            {' '}({paymentLabel('upi')} or cash — settle up anytime).
          </p>
        )}
      </div>
    </FormShell>
  );
}
