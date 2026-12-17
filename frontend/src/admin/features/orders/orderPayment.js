// The order's payment (pure helpers, no React): an optional advance, and how
// the advance and the remaining amount are paid (all optional).
//   form state: { advance: string, advanceMethod: ''|'GPAY'|'CASH', balanceMethod: ''|'GPAY'|'CASH' }

import { formatPrice, priceTextToCents } from '../../../utils/price';

// Same values as backend/src/models/Order.js.
export const PAYMENT_METHODS = Object.freeze([
  Object.freeze({ value: 'GPAY', label: 'GPay' }),
  Object.freeze({ value: 'CASH', label: 'Cash' }),
]);
export const paymentMethodLabel = (value) => PAYMENT_METHODS.find((method) => method.value === value)?.label || '';

export const EMPTY_PAYMENT = Object.freeze({ advance: '', advanceMethod: '', balanceMethod: '' });

/** Form state from a saved order's payment. */
export const paymentFromSaved = (payment) => ({
  advance: formatPrice(payment?.advance),
  advanceMethod: payment?.advanceMethod || '',
  balanceMethod: payment?.balanceMethod || '',
});

/** { advanceCents, balanceCents, error } against the order's total (cents). */
export const paymentSummary = (payment, totalCents) => {
  const text = payment.advance.trim();
  const cents = text ? priceTextToCents(text) : 0;
  if (cents === null) return { advanceCents: 0, balanceCents: totalCents, error: 'Enter a valid advance (e.g. 500 or 500.50).' };
  if (cents > totalCents) return { advanceCents: cents, balanceCents: 0, error: 'The advance cannot be more than the grand total.' };
  return { advanceCents: cents, balanceCents: totalCents - cents, error: '' };
};

/** The payment for the API: a method is only sent with an amount to pay. */
export const paymentPayload = (payment, totalCents) => {
  const { advanceCents, balanceCents } = paymentSummary(payment, totalCents);
  return {
    advance: payment.advance.trim() ? advanceCents / 100 : null,
    advanceMethod: advanceCents > 0 ? payment.advanceMethod || null : null,
    balanceMethod: balanceCents > 0 ? payment.balanceMethod || null : null,
  };
};
