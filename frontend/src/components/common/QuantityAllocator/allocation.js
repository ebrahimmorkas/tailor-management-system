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

/**
 * `total` shared out evenly between `keys` (the first ones get the extra
 * units): splitEvenly(10, ['a', 'b', 'c']) -> { a: '4', b: '3', c: '3' }.
 * Keys that would get 0 are left out.
 */
export const splitEvenly = (total, keys) => {
  const result = {};
  if (!keys.length || total <= 0) return result;
  const base = Math.floor(total / keys.length);
  const extra = total % keys.length;
  keys.forEach((key, i) => {
    const share = base + (i < extra ? 1 : 0);
    if (share > 0) result[key] = String(share);
  });
  return result;
};

/** Sum of the picked quantities. */
export const allocatedTotal = (value) => Object.values(value).reduce((sum, text) => sum + (Number(text) || 0), 0);
