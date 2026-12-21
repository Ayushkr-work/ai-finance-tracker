import { useRef, useState } from 'react';
import client from '../api/client';
import { useToast } from '../context/ToastContext';
import { errorMessage, formatINR, today } from '../utils/format';
import { CameraIcon, CheckIcon, SparklesIcon } from './Icons';
import { Modal } from './Modal';
import TransactionForm from './TransactionForm';

const MAX_BYTES = 5 * 1024 * 1024;
const TYPES = ['image/jpeg', 'image/png', 'image/webp'];

function readAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

/**
 * Scan a receipt photo -> AI extraction -> confirmation form (prefilled
 * TransactionForm). The image is sent once for extraction and never stored.
 * Without a GEMINI_API_KEY the backend says so and we fall back to manual
 * entry in the same form.
 */
export default function ReceiptScan({ onAdded }) {
  const { toast, toastError } = useToast();
  const fileRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [stage, setStage] = useState('pick'); // pick | scanning | confirm
  const [preview, setPreview] = useState('');
  const [notice, setNotice] = useState('');
  const [initial, setInitial] = useState(null);
  const [dragging, setDragging] = useState(false);

  const reset = () => {
    setStage('pick');
    setPreview('');
    setNotice('');
    setInitial(null);
    setDragging(false);
    if (fileRef.current) fileRef.current.value = '';
  };

  const close = () => { setOpen(false); reset(); };

  const handleFile = async (file) => {
    if (!file) return;
    if (!TYPES.includes(file.type)) {
      toastError('Please choose a JPG, PNG or WebP image.');
      return;
    }
    if (file.size > MAX_BYTES) {
      toastError('Receipt image must be 5 MB or smaller.');
      return;
    }
    setPreview(URL.createObjectURL(file));
    setStage('scanning');
    setNotice('');
    try {
      const imageBase64 = await readAsBase64(file);
      const { data } = await client.post('/ai/receipt-scan', {
        image_base64: imageBase64, mime_type: file.type,
      });
      if (data.mode === 'gemini' && data.extracted) {
        const ex = data.extracted;
        setInitial({
          type: 'expense',
          amount: ex.amount,
          category_id: ex.category_id,
          note: ex.note || ex.merchant || '',
          transaction_date: ex.transaction_date || today(),
          payment_method: 'upi',
        });
        setNotice(
          `Read ${formatINR(ex.amount)}${ex.merchant ? ` at ${ex.merchant}` : ''}`
          + ` · category: ${ex.category_name} (${ex.category_source})`
          + ` · confidence: ${ex.confidence}. Check the details, then save.`,
        );
      } else {
        setInitial({ type: 'expense', transaction_date: today(), payment_method: 'upi' });
        setNotice(data.message || 'Enter this expense manually.');
      }
      setStage('confirm');
    } catch (err) {
      toastError(errorMessage(err, 'Could not scan that receipt.'));
      setStage('pick');
    }
  };

  const handleSubmit = async (payload) => {
    await client.post('/transactions', payload);
    toast('Receipt expense added.');
    close();
    onAdded?.();
    window.dispatchEvent(new Event('aft:transaction-added'));
  };

  return (
    <>
      <button type="button" className="btn-secondary" onClick={() => setOpen(true)}>
        <CameraIcon className="h-4 w-4" /> Scan receipt
      </button>
      <Modal open={open} title="Scan a receipt" onClose={close}>
        {open && stage !== 'confirm' && (
          <div>
            <div
              role="button"
              tabIndex={0}
              aria-label="Upload a receipt image"
              className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition ${
                dragging ? 'border-accent bg-accent-soft' : 'border-border bg-surface-2 hover:border-accent/60'
              }`}
              onClick={() => stage !== 'scanning' && fileRef.current?.click()}
              onKeyDown={(e) => e.key === 'Enter' && fileRef.current?.click()}
              onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                handleFile(e.dataTransfer.files?.[0]);
              }}
            >
              {preview ? (
                <img src={preview} alt="Receipt preview" className="max-h-56 rounded-xl object-contain" />
              ) : (
                <>
                  <span className="flex h-12 w-12 items-center justify-center rounded-full bg-accent-soft text-accent">
                    <CameraIcon className="h-6 w-6" />
                  </span>
                  <p className="mt-3 text-sm font-semibold text-ink">Drop a receipt photo here, or click to choose</p>
                  <p className="mt-1 text-xs text-muted">JPG, PNG or WebP · up to 5 MB · the image is read once and never stored</p>
                </>
              )}
              {stage === 'scanning' && (
                <p className="animate-msg-in mt-4 flex items-center gap-2 text-sm font-medium text-accent">
                  <SparklesIcon className="h-4 w-4 animate-pulse" /> Reading your receipt with AI…
                </p>
              )}
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => handleFile(e.target.files?.[0])}
            />
            <div className="mt-5 flex justify-end">
              <button type="button" className="btn-secondary" onClick={close}>Cancel</button>
            </div>
          </div>
        )}
        {open && stage === 'confirm' && (
          <div>
            {preview && (
              <img src={preview} alt="Receipt preview" className="mb-4 max-h-40 w-full rounded-xl object-contain bg-surface-2" />
            )}
            {notice && (
              <p className="mb-4 flex items-start gap-2 rounded-[10px] border border-accent/30 bg-accent-soft px-3 py-2.5 text-sm text-ink">
                <CheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-accent" /> {notice}
              </p>
            )}
            <TransactionForm
              key={JSON.stringify(initial)}
              initial={initial}
              onSubmit={handleSubmit}
              onCancel={close}
            />
          </div>
        )}
      </Modal>
    </>
  );
}
