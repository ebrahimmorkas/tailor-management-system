// Plain-number helpers shared by modules that type or show quantities with a
// few decimals (roll sizes, meters, ...). Money has its own rules in price.js.

/**
 * A number for display with up to `maxDecimals` decimals and no trailing
 * zeros, grouped in thousands ("1,250", "27.5"). Empty for a missing value.
 */
export const formatNumber = (value, maxDecimals = 2) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '';
  return value.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: maxDecimals });
};

/**
 * What a decimal box may hold while typing: digits and one dot, at most
 * `decimals` decimals and `maxWholeDigits` whole digits. Kept as text so
 * "27." can still become "27.5". decimals 0 = digits only.
 */
export const sanitizeDecimalInput = (text, { decimals = 2, maxWholeDigits = 7 } = {}) => {
  const cleaned = String(text ?? '').replace(decimals > 0 ? /[^\d.]/g : /\D/g, '');
  const [whole, ...rest] = cleaned.split('.');
  const wholeDigits = whole.slice(0, maxWholeDigits);
  if (!rest.length || decimals === 0) return wholeDigits;
  return `${wholeDigits}.${rest.join('').slice(0, decimals)}`;
};

/**
 * Typed text -> number, or null when it is empty / not a number with at most
 * `decimals` decimals. Rounded to `decimals` so "55.50" and "55.5" are equal.
 */
export const decimalTextToNumber = (text, decimals = 2) => {
  const trimmed = String(text ?? '').trim();
  const pattern = decimals > 0 ? new RegExp(`^\\d+(?:\\.\\d{0,${decimals}})?$`) : /^\d+$/;
  if (!pattern.test(trimmed)) return null;
  const scale = 10 ** decimals;
  return Math.round(Number(trimmed) * scale) / scale;
};
