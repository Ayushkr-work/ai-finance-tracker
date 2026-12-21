export const PAYMENT_METHODS = [
  { value: 'upi', label: 'UPI' },
  { value: 'cash', label: 'Cash' },
  { value: 'card', label: 'Card' },
  { value: 'bank_transfer', label: 'Bank Transfer' },
  { value: 'net_banking', label: 'Net Banking' },
  { value: 'other', label: 'Other' },
];

export function normalizePaymentMethod(value) {
  if (!value) return 'upi';
  const key = String(value).toLowerCase().replace(/[\s-]+/g, '_');
  return PAYMENT_METHODS.some((m) => m.value === key) ? key : 'other';
}

export function paymentLabel(value) {
  if (!value) return '';
  const key = String(value).toLowerCase().replace(/[\s-]+/g, '_');
  return PAYMENT_METHODS.find((m) => m.value === key)?.label
    || String(value).replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}
