// Pure helpers for the Create Order form state (no React).
//
// state.sections: { [clothTypeId]: {
//   subTypeIds: string[]                 - selected sub types, in pick order
//   includeEmbroidery, includeMakkhi: boolean
//                                        - show / count that kind's tags; off
//                                          only hides them (nothing deleted)
//   blocks:     { [blockKey]: Block }    - one per selected sub type, or a
//                                          single BASE_BLOCK for a cloth shown
//                                          without sub types
// } }
//
// Block: { sets: MeasurementSet[] }     - 1..limits.measurementSetsMax, in order
//                                          (shown as "Measurement 1", "2", ...)
//
// MeasurementSet: {
//   id:          string                       - stable key for this screen only
//   values:      { [measurementId]: string }  - free text, optional
//   description: string                       - optional
//   quantity:    string                       - whole number, required
//   price:       string                       - price for ONE piece, optional
//   embroideries, makkhis: Array<{ id, quantity }>
//                - designs tagged on this set; quantity = how many of the
//                  set's pieces use it. A piece has at most one of each kind,
//                  so a kind's quantities add up to at most the set's.
// }
//
// Nothing above a set is typed: a sub type's quantity / amount and a cloth's
// total quantity / subtotal are sums of the sets (amount = quantity x price).
// Money is added up in whole cents so decimals never drift (0.1 + 0.2).

export const BASE_BLOCK = '_base';
export const DEFAULT_QUANTITY = '1';

let setSequence = 0;
/** A key unique on this screen (sets are never saved with it). */
const nextSetId = () => {
  setSequence += 1;
  return `set-${setSequence}`;
};

// The two kinds of design that can be tagged on a measurement set.
export const DESIGN_KINDS = Object.freeze([
  Object.freeze({ kind: 'embroidery', field: 'embroideries', includeKey: 'includeEmbroidery', label: 'Embroidery', plural: 'embroideries' }),
  Object.freeze({ kind: 'makkhi', field: 'makkhis', includeKey: 'includeMakkhi', label: 'Makkhi', plural: 'makkhi' }),
]);
export const DESIGN_KIND_BY_KEY = Object.freeze(Object.fromEntries(DESIGN_KINDS.map((d) => [d.kind, d])));

const NO_DESIGNS = Object.freeze({ embroidery: false, makkhi: false });

const ALL_DESIGNS = Object.freeze({ embroidery: true, makkhi: true });

/**
 * { embroidery, makkhi } - which kinds the section counts: ticked, and the
 * kind's master available to the vendor.
 */
export const includedDesigns = (section, available = ALL_DESIGNS) => ({
  embroidery: !!section.includeEmbroidery && !!available.embroidery,
  makkhi: !!section.includeMakkhi && !!available.makkhi,
});

/** Whether the cloth's section shows a sub type picker. */
export const hasSubTypes = (clothType, subTypesEnabled) => subTypesEnabled && clothType.subTypes.length > 0;

/** An empty measurement set. */
export const createSet = () => ({
  id: nextSetId(),
  values: {},
  description: '',
  quantity: DEFAULT_QUANTITY,
  price: '',
  embroideries: [],
  makkhis: [],
});

/** A block with one empty set. */
export const createBlock = () => ({ sets: [createSet()] });

/** A fresh section: the sub type with precedence 1 (the first) pre-selected. */
export const createSection = (clothType, subTypesEnabled) => {
  const base = { includeEmbroidery: false, includeMakkhi: false };
  if (!hasSubTypes(clothType, subTypesEnabled)) {
    return { ...base, subTypeIds: [], blocks: { [BASE_BLOCK]: createBlock() } };
  }
  const firstId = clothType.subTypes[0]._id;
  return { ...base, subTypeIds: [firstId], blocks: { [firstId]: createBlock() } };
};

/** The section with exactly these sub types: kept blocks as they were, new ones empty. */
export const withSubTypes = (section, subTypeIds) => {
  const blocks = {};
  subTypeIds.forEach((id) => {
    blocks[id] = section.blocks[id] || createBlock();
  });
  return { ...section, subTypeIds, blocks };
};

/** Whether any measurement of the set has a value. */
export const setHasMeasurements = (set) => Object.values(set.values).some((value) => value && value.trim());

/** Whether discarding the set would lose something the user typed or changed. */
export const setHasData = (set) => !!set && (
  setHasMeasurements(set)
  || set.description.trim() !== ''
  || set.price.trim() !== ''
  || set.quantity.trim() !== DEFAULT_QUANTITY
  || set.embroideries.length > 0
  || set.makkhis.length > 0
);

/** Whether any set of the section has a tag of this kind ('embroidery' | 'makkhi'). */
export const sectionHasTags = (section, kind) => {
  const { field } = DESIGN_KIND_BY_KEY[kind];
  return Object.values(section.blocks).some((block) => block.sets.some((set) => set[field].length > 0));
};

/** Whether discarding the block (a sub type) would lose something. */
export const blockHasData = (block) => !!block && block.sets.some(setHasData);

/** Whether discarding the section would lose something the user typed. */
export const sectionHasData = (section) => !!section && Object.values(section.blocks).some(blockHasData);

/** Digits only, at most as many as quantityMax has. */
export const sanitizeQuantity = (text, limits) => text.replace(/\D/g, '').slice(0, String(limits.quantityMax).length);

/**
 * Digits and one dot, at most priceDecimals decimals; the typed text is kept
 * as-is otherwise (so "12." can still become "12.5").
 */
export const sanitizePrice = (text, limits) => {
  const cleaned = text.replace(/[^\d.]/g, '');
  const [whole, ...rest] = cleaned.split('.');
  const wholeDigits = whole.slice(0, String(Math.floor(limits.priceMax)).length);
  if (!rest.length) return wholeDigits;
  return `${wholeDigits}.${rest.join('').slice(0, limits.priceDecimals)}`;
};

/** At most descriptionMaxLength characters. */
export const sanitizeDescription = (text, limits) => text.slice(0, limits.descriptionMaxLength);

const QUANTITY_PATTERN = /^\d+$/;

/** How many pieces the tags cover (invalid quantities count as 0). */
export const taggedPieces = (tags) => tags.reduce((sum, tag) => sum + (QUANTITY_PATTERN.test(tag.quantity) ? Number(tag.quantity) : 0), 0);

const PRICE_PATTERN = /^(\d+)(?:\.(\d{0,2}))?$/;

/** A valid whole quantity, else 0 (so totals never show NaN). */
const quantityOf = (text) => {
  const trimmed = text.trim();
  return QUANTITY_PATTERN.test(trimmed) ? Number(trimmed) : 0;
};

/** The price in whole cents ("450.5" -> 45050), else 0. */
const priceCentsOf = (text) => {
  const match = PRICE_PATTERN.exec(text.trim());
  if (!match) return 0;
  return Number(match[1]) * 100 + Number((match[2] || '').padEnd(2, '0'));
};

const ZERO = Object.freeze({ quantity: 0, amountCents: 0 });
const addTotals = (a, b) => ({ quantity: a.quantity + b.quantity, amountCents: a.amountCents + b.amountCents });

/** One set's quantity and amount (quantity x price) in cents. */
export const setTotals = (set) => {
  const quantity = quantityOf(set.quantity);
  return { quantity, amountCents: quantity * priceCentsOf(set.price) };
};

/** A sub type's quantity and amount: the sums of its sets. */
export const blockTotals = (block) => block.sets.reduce((totals, set) => addTotals(totals, setTotals(set)), ZERO);

/** A cloth's total quantity and subtotal (cents): the sums of its blocks. */
export const sectionTotals = (section) => Object.values(section.blocks)
  .reduce((totals, block) => addTotals(totals, blockTotals(block)), ZERO);

/** Plain number from cents: whole amounts without decimals ("1250"), otherwise two ("1250.50"). */
export const formatAmount = (cents) => {
  const whole = Math.floor(cents / 100);
  const fraction = cents % 100;
  return fraction ? `${whole}.${String(fraction).padStart(2, '0')}` : String(whole);
};

/**
 * { quantity?, price?, description?, embroideries?, makkhis? } messages for
 * one set. Tags of a kind the section does not include are not checked.
 */
export const validateSet = (set, limits, include = NO_DESIGNS) => {
  const errors = {};
  const quantity = set.quantity.trim();
  if (!quantity) errors.quantity = 'Quantity is required.';
  else {
    const value = Number(quantity);
    if (!QUANTITY_PATTERN.test(quantity) || value < limits.quantityMin) errors.quantity = `Quantity must be at least ${limits.quantityMin}.`;
    else if (value > limits.quantityMax) errors.quantity = `Quantity must be at most ${limits.quantityMax}.`;
  }

  const price = set.price.trim();
  if (price) {
    const value = Number(price);
    if (!/^\d+(\.\d+)?$/.test(price) || Number.isNaN(value)) errors.price = 'Enter a valid price (e.g. 450 or 450.50).';
    else if (value < limits.priceMin) errors.price = `Price cannot be below ${limits.priceMin}.`;
    else if (value > limits.priceMax) errors.price = `Price must be at most ${limits.priceMax}.`;
  }

  if (set.description.length > limits.descriptionMaxLength) {
    errors.description = `Description must be at most ${limits.descriptionMaxLength} characters.`;
  }

  const pieces = quantityOf(set.quantity);
  DESIGN_KINDS.forEach(({ kind, field, label }) => {
    const tags = set[field];
    if (!include[kind] || tags.length === 0) return;
    const used = taggedPieces(tags);
    if (tags.length > limits.designTagsMax) {
      errors[field] = `At most ${limits.designTagsMax} ${label.toLowerCase()} per measurement.`;
    } else if (tags.some((tag) => !QUANTITY_PATTERN.test(tag.quantity) || Number(tag.quantity) < 1)) {
      errors[field] = `Each ${label.toLowerCase()} needs at least 1 piece.`;
    } else if (used > pieces) {
      errors[field] = `${label} is set on ${used} piece${used === 1 ? '' : 's'}, but this measurement has only ${pieces}.`;
    }
  });
  return errors;
};

/** Whether the set has a problem to fix. */
export const setHasErrors = (set, limits, include = NO_DESIGNS) => Object.keys(validateSet(set, limits, include)).length > 0;

/** Whether any set of the block has a problem to fix. */
export const blockHasErrors = (block, limits, include = NO_DESIGNS) => block.sets.some((set) => setHasErrors(set, limits, include));

/** Whether any set of the section has a problem to fix. */
export const sectionHasErrors = (section, limits, available = ALL_DESIGNS) => {
  const include = includedDesigns(section, available);
  return Object.values(section.blocks).some((block) => blockHasErrors(block, limits, include));
};
