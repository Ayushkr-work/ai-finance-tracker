import { formatDate, formatSignedINR } from '../utils/format';
import CategoryChip from './CategoryChip';
import { paymentLabel } from '../utils/payment';
import { PencilIcon, TrashIcon } from './Icons';

export default function TransactionRow({ transaction, onEdit, onDelete }) {
  const t = transaction;
  return (
    <li className="group flex items-center gap-3 px-5 py-4 transition-colors duration-200 hover:bg-surface-2">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-ink">{t.note || t.category_name || 'Transaction'}</p>
        <div className="mt-1.5 flex flex-wrap items-center gap-2">
          <CategoryChip name={t.category_name} icon={t.category_icon} color={t.category_color} />
          <span className="text-xs text-muted">
            {formatDate(t.transaction_date)}
            {t.payment_method ? ` · ${paymentLabel(t.payment_method)}` : ''}
            {t.wallet_name ? ` · ${t.wallet_name}` : ''}
          </span>
        </div>
      </div>
      <p className={`tnum shrink-0 text-sm font-semibold ${t.type === 'income' ? 'text-positive' : 'text-ink'}`}>
        {formatSignedINR(t.amount, t.type)}
      </p>
      {(onEdit || onDelete) && (
        <div className="flex shrink-0 gap-1.5">
          {onEdit && (
            <button type="button" className="icon-btn h-8 w-8" onClick={() => onEdit(t)} aria-label="Edit transaction">
              <PencilIcon className="h-4 w-4" />
            </button>
          )}
          {onDelete && (
            <button type="button" className="icon-btn h-8 w-8 hover:text-negative" onClick={() => onDelete(t)} aria-label="Delete transaction">
              <TrashIcon className="h-4 w-4" />
            </button>
          )}
        </div>
      )}
    </li>
  );
}
