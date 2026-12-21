import { useEffect, useRef, useState } from 'react';
import client from '../api/client';
import { AlertIcon, CheckIcon, DownloadIcon, UploadIcon, XIcon } from './Icons';
import { useToast } from '../context/ToastContext';
import { errorMessage, formatINR } from '../utils/format';

/**
 * Phase 4 CSV import: upload a bank statement (or this app's export),
 * preview parsed rows with duplicate flags + category suggestions,
 * then confirm the selected rows.
 */
export default function CsvImport({ categories, wallets, onImported }) {
  const { toast, toastError } = useToast();
  const [open, setOpen] = useState(false);
  const [stage, setStage] = useState('pick'); // pick | preview | done
  const [busy, setBusy] = useState(false);
  const [fileName, setFileName] = useState('');
  const [rows, setRows] = useState([]);
  const [errors, setErrors] = useState([]);
  const [selected, setSelected] = useState(() => new Set());
  const [walletId, setWalletId] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const fileRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open]);

  const reset = () => {
    setStage('pick');
    setRows([]);
    setErrors([]);
    setSelected(new Set());
    setFileName('');
  };

  const openDialog = () => { reset(); setOpen(true); };

  const downloadTemplate = async () => {
    try {
      const { data } = await client.get('/transactions/import/template', { responseType: 'blob' });
      const url = URL.createObjectURL(data);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'finance-tracker-import-template.csv';
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      toastError(errorMessage(err, 'Could not download the template.'));
    }
  };

  const handleFile = async (file) => {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      toastError('CSV is too large (max 2 MB). Split it into smaller files.');
      return;
    }
    setBusy(true);
    setFileName(file.name);
    try {
      const text = await file.text();
      const { data } = await client.post('/transactions/import', { csv_text: text });
      const preview = data.rows || [];
      setRows(preview);
      setErrors(data.errors || []);
      // Pre-select everything except likely duplicates.
      setSelected(new Set(preview.filter((r) => !r.is_duplicate).map((r) => r.row_number)));
      setStage('preview');
      if (!preview.length) toastError('No importable rows found — check the errors below.');
    } catch (err) {
      toastError(errorMessage(err, 'Could not read that CSV.'));
    } finally {
      setBusy(false);
    }
  };

  const toggleRow = (rowNumber) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(rowNumber)) next.delete(rowNumber);
      else next.add(rowNumber);
      return next;
    });
  };

  const setRowCategory = (rowNumber, categoryId) => {
    setRows((prev) => prev.map((r) => (
      r.row_number === rowNumber
        ? { ...r, category_id: categoryId ? Number(categoryId) : null }
        : r
    )));
  };

  const confirmImport = async () => {
    const chosen = rows.filter((r) => selected.has(r.row_number));
    if (!chosen.length) {
      toastError('Select at least one row to import.');
      return;
    }
    setBusy(true);
    try {
      const { data } = await client.post('/transactions/import/confirm', {
        rows: chosen.map((r) => ({
          transaction_date: r.transaction_date,
          type: r.type,
          amount: r.amount,
          note: r.note,
          category_id: r.category_id,
          payment_method: r.payment_method,
          wallet_id: walletId ? Number(walletId) : undefined,
        })),
        skip_duplicates: true,
      });
      toast(
        `Imported ${data.inserted} transaction${data.inserted === 1 ? '' : 's'}`
        + (data.skipped_duplicates ? `, skipped ${data.skipped_duplicates} duplicate${data.skipped_duplicates === 1 ? '' : 's'}` : '')
        + '.',
      );
      setOpen(false);
      if (onImported) onImported();
    } catch (err) {
      toastError(errorMessage(err, 'Import failed — nothing was added.'));
    } finally {
      setBusy(false);
    }
  };

  const duplicateCount = rows.filter((r) => r.is_duplicate).length;
  const selectedTotal = rows
    .filter((r) => selected.has(r.row_number))
    .reduce((sum, r) => sum + (r.type === 'income' ? r.amount : -r.amount), 0);

  return (
    <>
      <button type="button" className="btn-secondary" onClick={openDialog}>
        <UploadIcon className="h-4 w-4" /> Import CSV
      </button>

      {open && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="Import transactions from CSV">
          <button type="button" aria-label="Close dialog" className="animate-fade absolute inset-0 bg-black/45 backdrop-blur-[2px]" onClick={() => setOpen(false)} />
          <div className="animate-pop relative flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-[20px] border border-border bg-surface shadow-pop sm:rounded-[20px]">
            <div className="flex items-start justify-between gap-4 p-5 pb-3 sm:p-6 sm:pb-3">
              <div>
                <h2 className="text-lg font-semibold text-ink">Import transactions</h2>
                <p className="mt-1 text-sm text-muted">
                  Bank statement CSV or this app&apos;s own export. Nothing is added until you confirm.
                </p>
              </div>
              <button type="button" className="icon-btn shrink-0" onClick={() => setOpen(false)} aria-label="Close">
                <XIcon className="h-4 w-4" />
              </button>
            </div>

            <div className="overflow-y-auto px-5 pb-5 sm:px-6 sm:pb-6">
              {stage === 'pick' && (
                <>
                  <div
                    className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-4 py-10 text-center transition-colors ${dragOver ? 'border-[var(--accent)] bg-[var(--accent-soft)]' : 'border-border'}`}
                    onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                    onDragLeave={() => setDragOver(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragOver(false);
                      handleFile(e.dataTransfer.files?.[0]);
                    }}
                  >
                    <UploadIcon className="h-8 w-8 text-muted" />
                    <p className="mt-3 text-sm font-medium text-ink">Drag &amp; drop your CSV here</p>
                    <p className="mt-1 text-xs text-muted">Date + Amount, or Debit/Credit columns. DD/MM/YYYY dates and ₹ amounts are understood.</p>
                    <button
                      type="button"
                      className="btn-primary mt-4"
                      disabled={busy}
                      onClick={() => fileRef.current?.click()}
                    >
                      {busy ? 'Reading…' : 'Choose CSV file'}
                    </button>
                    <input
                      ref={fileRef}
                      type="file"
                      accept=".csv,text/csv"
                      className="hidden"
                      onChange={(e) => { handleFile(e.target.files?.[0]); e.target.value = ''; }}
                    />
                  </div>
                  <button type="button" className="btn-secondary mt-4" onClick={downloadTemplate}>
                    <DownloadIcon className="h-4 w-4" /> Download sample template
                  </button>
                </>
              )}

              {stage === 'preview' && (
                <>
                  <div className="mb-3 flex flex-wrap items-center gap-2 text-sm text-muted">
                    <span className="font-medium text-ink">{fileName}</span>
                    <span>· {rows.length} rows parsed</span>
                    {duplicateCount > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">
                        <AlertIcon className="h-3 w-3" /> {duplicateCount} possible duplicate{duplicateCount === 1 ? '' : 's'} (unticked)
                      </span>
                    )}
                    {errors.length > 0 && <span>· {errors.length} row error{errors.length === 1 ? '' : 's'}</span>}
                  </div>

                  {errors.length > 0 && (
                    <div className="mb-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-200">
                      <p className="font-medium">Rows that could not be read (they will not be imported):</p>
                      <ul className="mt-1 list-disc pl-5">
                        {errors.slice(0, 8).map((e) => (
                          <li key={`${e.row_number}-${e.message}`}>Line {e.row_number}: {e.message}</li>
                        ))}
                        {errors.length > 8 && <li>…and {errors.length - 8} more</li>}
                      </ul>
                    </div>
                  )}

                  {rows.length > 0 && (
                    <>
                      <div className="mb-3 flex flex-wrap items-center gap-3">
                        <label className="text-sm text-muted" htmlFor="import-wallet">Import into wallet</label>
                        <select
                          id="import-wallet"
                          className="input w-auto"
                          value={walletId}
                          onChange={(e) => setWalletId(e.target.value)}
                        >
                          <option value="">Default wallet</option>
                          {(wallets || []).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                        </select>
                        <button
                          type="button"
                          className="text-sm font-medium text-[var(--accent)] hover:underline"
                          onClick={() => setSelected(new Set(rows.map((r) => r.row_number)))}
                        >
                          Select all
                        </button>
                        <button
                          type="button"
                          className="text-sm font-medium text-[var(--accent)] hover:underline"
                          onClick={() => setSelected(new Set(rows.filter((r) => !r.is_duplicate).map((r) => r.row_number)))}
                        >
                          Select non-duplicates
                        </button>
                      </div>

                      <div className="overflow-x-auto rounded-xl border border-border">
                        <table className="w-full min-w-[640px] text-sm">
                          <thead>
                            <tr className="bg-[var(--accent-soft)] text-left text-xs uppercase tracking-wide text-muted">
                              <th className="px-3 py-2 font-medium">Add</th>
                              <th className="px-3 py-2 font-medium">Date</th>
                              <th className="px-3 py-2 font-medium">Note</th>
                              <th className="px-3 py-2 font-medium">Category</th>
                              <th className="px-3 py-2 text-right font-medium">Amount</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--border)]">
                            {rows.map((r) => (
                              <tr key={r.row_number} className={r.is_duplicate ? 'opacity-60' : ''}>
                                <td className="px-3 py-2">
                                  <input
                                    type="checkbox"
                                    className="h-4 w-4 accent-[#2196F3]"
                                    checked={selected.has(r.row_number)}
                                    onChange={() => toggleRow(r.row_number)}
                                    aria-label={`Import row ${r.row_number}`}
                                  />
                                </td>
                                <td className="whitespace-nowrap px-3 py-2 text-muted">{r.transaction_date}</td>
                                <td className="max-w-[240px] truncate px-3 py-2 text-ink" title={r.note || ''}>
                                  {r.note || '—'}
                                  {r.is_duplicate && (
                                    <span className="ml-2 rounded-full bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">duplicate?</span>
                                  )}
                                </td>
                                <td className="px-3 py-2">
                                  <select
                                    className="input py-1.5 text-sm"
                                    value={r.category_id || ''}
                                    onChange={(e) => setRowCategory(r.row_number, e.target.value)}
                                    aria-label={`Category for row ${r.row_number}`}
                                  >
                                    <option value="">Uncategorized</option>
                                    {(categories || [])
                                      .filter((c) => !c.type || c.type === r.type || c.type === 'both')
                                      .map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                                  </select>
                                  {r.suggestion_source && r.category_id && (
                                    <span className="mt-0.5 block text-[11px] text-muted">
                                      {r.suggestion_source === 'history' ? 'learned from your history'
                                        : r.suggestion_source === 'csv' ? 'from CSV' : 'suggested'}
                                    </span>
                                  )}
                                </td>
                                <td className={`whitespace-nowrap px-3 py-2 text-right font-medium tabular-nums ${r.type === 'income' ? 'text-green-700 dark:text-green-400' : 'text-ink'}`}>
                                  {r.type === 'income' ? '+' : '−'}{formatINR(r.amount)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                        <p className="text-sm text-muted">
                          {selected.size} of {rows.length} selected · net {formatINR(selectedTotal)}
                        </p>
                        <div className="flex gap-2">
                          <button type="button" className="btn-secondary" onClick={reset} disabled={busy}>
                            Choose another file
                          </button>
                          <button
                            type="button"
                            className="btn-primary"
                            onClick={confirmImport}
                            disabled={busy || selected.size === 0}
                          >
                            <CheckIcon className="h-4 w-4" />
                            {busy ? 'Importing…' : `Import ${selected.size} transaction${selected.size === 1 ? '' : 's'}`}
                          </button>
                        </div>
                      </div>
                    </>
                  )}

                  {rows.length === 0 && (
                    <button type="button" className="btn-secondary mt-2" onClick={reset}>
                      Choose another file
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
