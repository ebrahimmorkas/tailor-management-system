// Helpers for QuantityAllocator values ({ [key]: quantityText }).

/** Picked rows as [{ key, quantity: number }] (empty / 0 left out). */
export const allocatedRows = (value) => Object.entries(value)
  .map(([key, text]) => ({ key, quantity: Number(text) || 0 }))
  .filter((row) => row.quantity > 0);

/** Row errors for quantities above a row's max: { [key]: message }. */
export const allocationErrors = (items, value, unit = 'pcs') => {
  const errors = {};
  items.forEach((item) => {
    const text = value[item.key];
    if (text === undefined) return;
    const n = Number(text);
    if (!Number.isInteger(n) || n < 1) errors[item.key] = 'Enter at least 1, or untick it.';
    else if (n > item.max) errors[item.key] = `At most ${item.max} ${unit}.`;
  });
  return errors;
};

/** Sum of the picked quantities. */
export const allocatedTotal = (value) => Object.values(value).reduce((sum, text) => sum + (Number(text) || 0), 0);
