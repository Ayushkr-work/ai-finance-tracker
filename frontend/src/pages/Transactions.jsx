import { useCallback, useEffect, useRef, useState } from 'react';
import client from '../api/client';
import { ChevronLeftIcon, ChevronRightIcon, DownloadIcon, PlusIcon, SearchIcon } from '../components/Icons';
import ReceiptScan from '../components/ReceiptScan';
import CsvImport from '../components/CsvImport';
import { PageHeader } from '../components/Layout';
import { ConfirmDialog, Modal } from '../components/Modal';
import { EmptyState, ErrorState, ListSkeleton } from '../components/States';
import TransactionForm from '../components/TransactionForm';
import TransactionRow from '../components/TransactionRow';
import QuickAdd from '../components/QuickAdd';
import { PAYMENT_METHODS } from '../utils/payment';
import { useToast } from '../context/ToastContext';
import { errorMessage, formatINR } from '../utils/format';

const PAGE_LIMIT = 10;

export default function Transactions() {
  const { toast, toastError } = useToast();
  const [transactions, setTransactions] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [type, setType] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [month, setMonth] = useState('');
  const [categories, setCategories] = useState([]);
  const [paymentMethod, setPaymentMethod] = useState('');
  const [walletId, setWalletId] = useState('');
  const [wallets, setWallets] = useState([]);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const requestRef = useRef(0);

  // Debounce the search box.
  useEffect(() => {
    const id = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(id);
  }, [searchInput]);

  useEffect(() => {
    client
      .get('/categories')
      .then(({ data }) => setCategories(data.categories || []))
      .catch(() => setCategories([]));
    client.get('/wallets')
      .then(({ data }) => setWallets(data.wallets || []))
      .catch(() => setWallets([]));
  }, []);

  const load = useCallback(async () => {
    const requestId = ++requestRef.current;
    setLoading(true);
    setError('');
    try {
      const params = { page, limit: PAGE_LIMIT };
      if (search) params.search = search;
      if (type) params.type = type;
      if (categoryId) params.category_id = categoryId;
      if (month) params.month = month;
      if (paymentMethod) params.payment_method = paymentMethod;
      if (walletId) params.wallet_id = walletId;
      const { data } = await client.get('/transactions', { params });
      if (requestRef.current !== requestId) return;
      setTransactions(data.transactions || []);
      setTotal(Number(data.total) || 0);
    } catch (err) {
      if (requestRef.current !== requestId) return;
      setError(errorMessage(err, 'Could not load transactions.'));
    } finally {
      if (requestRef.current === requestId) setLoading(false);
    }
  }, [page, search, type, categoryId, month, paymentMethod, walletId]);

  useEffect(() => {
    load();
  }, [load]);

  const exportFile = async (kind) => {
    try {
      const params = {};
      if (search) params.search = search;
      if (type) params.type = type;
      if (categoryId) params.category_id = categoryId;
      if (month) params.month = month;
      if (paymentMethod) params.payment_method = paymentMethod;
      if (walletId) params.wallet_id = walletId;
      if (kind === 'csv') {
        const { data } = await client.get('/ai/export/transactions.csv', { params, responseType: 'blob' });
        const url = URL.createObjectURL(data);
        const a = document.createElement('a');
        a.href = url;
        a.download = `transactions${month ? `-${month}` : ''}.csv`;
        a.click();
        URL.revokeObjectURL(url);
        toast('CSV exported.');
      } else if (kind === 'pdf') {
        const { data } = await client.get('/ai/export/monthly-report.pdf', {
          params: { month: month || undefined }, responseType: 'blob',
        });
        const url = URL.createObjectURL(data);
        const a = document.createElement('a');
        a.href = url;
        a.download = `money-report${month ? `-${month}` : ''}.pdf`;
        a.click();
        URL.revokeObjectURL(url);
        toast('PDF report downloaded.');
      } else {
        const { data } = await client.get('/ai/export/monthly-report', {
          params: { month: month || undefined }, responseType: 'text',
        });
        const url = URL.createObjectURL(new Blob([data], { type: 'text/html' }));
        window.open(url, '_blank', 'noopener');
        toast('Monthly report opened — use Print / Save as PDF.');
      }
    } catch (err) {
      toastError(errorMessage(err, 'Export failed.'));
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / PAGE_LIMIT));
  const hasFilters = Boolean(search || type || categoryId || month || paymentMethod || walletId);

  const clearFilters = () => {
    setSearchInput('');
    setSearch('');
    setType('');
    setCategoryId('');
    setMonth('');
    setPaymentMethod('');
    setWalletId('');
    setPage(1);
  };

  const openAdd = () => {
    setEditing(null);
    setFormOpen(true);
  };

  const openEdit = (transaction) => {
    setEditing(transaction);
    setFormOpen(true);
  };

  const handleSubmit = async (payload) => {
    if (editing) {
      await client.put(`/transactions/${editing.id}`, payload);
      toast('Transaction updated.');
    } else {
      await client.post('/transactions', payload);
      toast('Transaction added.');
    }
    setFormOpen(false);
    setEditing(null);
    load();
  };

  const handleDelete = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      await client.delete(`/transactions/${deleting.id}`);
      toast('Transaction deleted.');
      setDeleting(null);
      // If we removed the last row of a later page, step back a page.
      if (transactions.length === 1 && page > 1) setPage(page - 1);
      else load();
    } catch (err) {
      toastError(errorMessage(err, 'Could not delete this transaction.'));
    } finally {
      setDeleteBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Transactions"
        subtitle="Every income and expense, searchable and filterable."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="btn-secondary" onClick={() => exportFile('csv')}>
              <DownloadIcon className="h-4 w-4" /> CSV
            </button>
            <button type="button" className="btn-secondary" onClick={() => exportFile('pdf')}>
              <DownloadIcon className="h-4 w-4" /> PDF report
            </button>
            <CsvImport categories={categories} wallets={wallets} onImported={load} />
            <ReceiptScan onAdded={load} />
            <button type="button" className="btn-primary" onClick={openAdd}>
              <PlusIcon className="h-4 w-4" /> Add transaction
            </button>
          </div>
        }
      />

      <div className="mb-4">
        <QuickAdd onAdded={load} />
      </div>

      <div className="card mb-4 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[1fr_150px_180px_160px_150px_160px]">
        <div className="relative">
          <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <label className="sr-only" htmlFor="tx-search">Search transactions</label>
          <input
            id="tx-search"
            className="input pl-9"
            type="search"
            placeholder="Search notes…"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
        </div>
        <div>
          <label className="sr-only" htmlFor="tx-type-filter">Filter by type</label>
          <select id="tx-type-filter" className="input" value={type} onChange={(e) => { setType(e.target.value); setPage(1); }}>
            <option value="">All types</option>
            <option value="expense">Expenses</option>
            <option value="income">Income</option>
          </select>
        </div>
        <div>
          <label className="sr-only" htmlFor="tx-category-filter">Filter by category</label>
          <select id="tx-category-filter" className="input" value={categoryId} onChange={(e) => { setCategoryId(e.target.value); setPage(1); }}>
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.icon ? `${c.icon} ` : ''}{c.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="sr-only" htmlFor="tx-month-filter">Filter by month</label>
          <input id="tx-month-filter" className="input" type="month" value={month} onChange={(e) => { setMonth(e.target.value); setPage(1); }} />
        </div>
        <div>
          <label className="sr-only" htmlFor="tx-payment-filter">Filter by payment method</label>
          <select id="tx-payment-filter" className="input" value={paymentMethod} onChange={(e) => { setPaymentMethod(e.target.value); setPage(1); }}>
            <option value="">All payments</option>
            {PAYMENT_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
          </select>
        </div>
        <div>
          <label className="sr-only" htmlFor="tx-wallet-filter">Filter by wallet</label>
          <select id="tx-wallet-filter" className="input" value={walletId} onChange={(e) => { setWalletId(e.target.value); setPage(1); }}>
            <option value="">All wallets</option>
            {wallets.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </select>
        </div>
      </div>

      {error && !loading ? (
        <ErrorState message={error} onRetry={load} />
      ) : loading && transactions.length === 0 ? (
        <ListSkeleton rows={6} />
      ) : transactions.length === 0 ? (
        <div className="card">
          <EmptyState
            title={hasFilters ? 'No transactions match these filters' : 'No transactions yet'}
            message={
              hasFilters
                ? 'Try a different search, category or month.'
                : 'Add your first income or expense to start tracking.'
            }
            action={
              hasFilters ? (
                <button type="button" className="btn-secondary" onClick={clearFilters}>Clear filters</button>
              ) : (
                <button type="button" className="btn-primary" onClick={openAdd}>
                  <PlusIcon className="h-4 w-4" /> Add transaction
                </button>
              )
            }
          />
        </div>
      ) : (
        <>
          <div className={`card ${loading ? 'opacity-60 transition-opacity' : 'transition-opacity'}`}>
            <ul className="divide-y divide-[var(--border)]">
              {transactions.map((t) => (
                <TransactionRow key={t.id} transaction={t} onEdit={openEdit} onDelete={setDeleting} />
              ))}
            </ul>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted">
              Showing {(page - 1) * PAGE_LIMIT + 1}–{Math.min(page * PAGE_LIMIT, total)} of {total} transactions
            </p>
            <div className="flex items-center gap-2">
              <button type="button" className="btn-secondary group px-3 py-2" disabled={page <= 1 || loading} onClick={() => setPage(page - 1)}>
                <ChevronLeftIcon className="h-4 w-4 transition-transform duration-200 group-hover:-translate-x-0.5" /> Previous
              </button>
              <span className="text-sm text-muted">Page {page} of {totalPages}</span>
              <button type="button" className="btn-secondary group px-3 py-2" disabled={page >= totalPages || loading} onClick={() => setPage(page + 1)}>
                Next <ChevronRightIcon className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
              </button>
            </div>
          </div>
        </>
      )}

      <Modal open={formOpen} title={editing ? 'Edit transaction' : 'Add transaction'} onClose={() => setFormOpen(false)}>
        {formOpen && (
          <TransactionForm
            key={editing?.id ?? 'new'}
            initial={editing}
            onSubmit={handleSubmit}
            onCancel={() => setFormOpen(false)}
          />
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete transaction?"
        message={
          deleting
            ? `This will permanently delete "${deleting.note || deleting.category_name || 'this transaction'}" (${formatINR(deleting.amount)}). This cannot be undone.`
            : ''
        }
        busy={deleteBusy}
        onConfirm={handleDelete}
        onClose={() => setDeleting(null)}
      />
    </>
  );
}
