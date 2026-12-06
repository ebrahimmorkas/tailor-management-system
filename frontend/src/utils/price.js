// Money helpers shared by every module that types or shows a price / amount.
// Same rules as the backend (models/common/price.js + validations/common/priceValidations.js):
// a number from 0 up to the max, at most two decimals. Totals are added up in
// whole cents so decimals never drift (0.1 + 0.2).

export const PRICE_MIN = 0;
export const PRICE_MAX = 9999999.99;
export const PRICE_DECIMALS = 2;

const PRICE_TEXT = /^(\d+)(?:\.(\d{0,2}))?$/;

/**
 * What a price box may hold while typing: digits and one dot, no more whole
 * digits than `max` has and at most `decimals` decimals. Kept as text so
 * "12." can still become "12.5".
 */
export const sanitizePriceInput = (text, { max = PRICE_MAX, decimals = PRICE_DECIMALS } = {}) => {
  const cleaned = String(text ?? '').replace(/[^\d.]/g, '');
  const [whole, ...rest] = cleaned.split('.');
  const wholeDigits = whole.slice(0, String(Math.floor(max)).length);
  if (!rest.length) return wholeDigits;
  return `${wholeDigits}.${rest.join('').slice(0, decimals)}`;
};

/** Typed text -> whole cents ("450.5" -> 45050); null when empty or not a valid price. */
export const priceTextToCents = (text) => {
  const match = PRICE_TEXT.exec(String(text ?? '').trim());
  if (!match) return null;
  return Number(match[1]) * 100 + Number((match[2] || '').padEnd(2, '0'));
};

/** A saved price (number or null) -> whole cents; null stays null. */
export const priceToCents = (value) => (typeof value === 'number' && Number.isFinite(value) ? Math.round(value * 100) : null);

/** Plain number from cents: whole amounts without decimals ("1250"), otherwise two ("1250.50"). */
export const formatAmount = (cents) => {
  const safe = Math.max(0, Math.round(cents || 0));
  const whole = Math.floor(safe / 100);
  const fraction = safe % 100;
  return fraction ? `${whole}.${String(fraction).padStart(2, '0')}` : String(whole);
};

/** A saved price for display / an input's starting text: "450", "450.50", or '' when not set. */
export const formatPrice = (value) => {
  const cents = priceToCents(value);
  return cents === null ? '' : formatAmount(cents);
};

/**
 * Message for a typed price, or '' when it is fine.
 * @param {string} text
 * @param {Object} [options]
 * @param {boolean} [options.required=false]
 * @param {string} [options.label='Price']
 * @param {number} [options.max=PRICE_MAX]
 */
export const priceError = (text, { required = false, label = 'Price', max = PRICE_MAX } = {}) => {
  const trimmed = String(text ?? '').trim();
  if (!trimmed) return required ? `${label} is required.` : '';
  const cents = priceTextToCents(trimmed);
  if (cents === null) return `Enter a valid ${label.toLowerCase()} (e.g. 450 or 450.50).`;
  if (cents > Math.round(max * 100)) return `${label} must be at most ${max}.`;
  return '';
};

/** Typed text -> the number the API takes; '' -> null. Call after priceError passed. */
export const priceTextToNumber = (text) => {
  const cents = priceTextToCents(text);
  return cents === null ? null : cents / 100;
};
