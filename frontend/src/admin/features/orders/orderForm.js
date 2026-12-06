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
// Block: {
//   sets:   MeasurementSet[]  - 1..limits.measurementSetsMax, in order
//                               (shown as "Measurement 1", "2", ...)
//   amount: string | null     - the sub type's amount as typed over the
//                               calculated one; null = use the calculated one
// }
//
// MeasurementSet: {
//   id:          string                       - stable key for this screen only
//   values:      { [measurementId]: string }  - free text, optional
//   description: string                       - optional
//   quantity:    string                       - whole number, required
//   embroideries, makkhis: Array<{ id, quantity }>
//                - designs tagged on this set; quantity = how many of the
//                  set's pieces use it. A piece has at most one of each kind,
//                  so a kind's quantities add up to at most the set's.
// }
//
// Pricing (all in whole cents, so decimals never drift):
//   a block's calculated amount = its pieces x the price for one piece (the
//     sub type's, or the cloth's for BASE_BLOCK; none set = 0)
//     + for every INCLUDED design kind, each tag's pieces x that design's price
//   a block's amount = what was typed over it, else the calculated amount
//   a cloth's subtotal = the sum of its blocks' amounts
// A typed amount is kept when quantities or tags change later; the screen
// shows the new calculated amount next to it with a reset.

import { sanitizePriceInput, priceTextToCents, priceToCents, formatAmount } from '../../../utils/price';

export { formatAmount };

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
  embroideries: [],
  makkhis: [],
});

/** A block with one empty set, priced automatically. */
export const createBlock = () => ({ sets: [createSet()], amount: null });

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
export const blockHasData = (block) => !!block && (block.amount !== null || block.sets.some(setHasData));

/** Whether discarding the section would lose something the user typed. */
export const sectionHasData = (section) => !!section && Object.values(section.blocks).some(blockHasData);

/** Digits only, at most as many as quantityMax has. */
export const sanitizeQuantity = (text, limits) => text.replace(/\D/g, '').slice(0, String(limits.quantityMax).length);

/** A typed amount: digits and one dot, within the amount limits. */
export const sanitizeAmount = (text, limits) => sanitizePriceInput(text, { max: limits.amountMax, decimals: limits.amountDecimals });

/** At most descriptionMaxLength characters. */
export const sanitizeDescription = (text, limits) => text.slice(0, limits.descriptionMaxLength);

const QUANTITY_PATTERN = /^\d+$/;

/** How many pieces the tags cover (invalid quantities count as 0). */
export const taggedPieces = (tags) => tags.reduce((sum, tag) => sum + (QUANTITY_PATTERN.test(tag.quantity) ? Number(tag.quantity) : 0), 0);

/** A valid whole quantity, else 0 (so totals never show NaN). */
const quantityOf = (text) => {
  const trimmed = text.trim();
  return QUANTITY_PATTERN.test(trimmed) ? Number(trimmed) : 0;
};

/** One set's pieces. */
export const setQuantity = (set) => quantityOf(set.quantity);

/** A design's price for one piece in cents; a design no longer active / without a price = 0. */
const designCentsOf = (catalog, id) => priceToCents(catalog?.byId.get(id)?.price) ?? 0;

/**
 * The designs' share of one set, in cents: every tag's pieces x that design's
 * price, for the kinds the section includes.
 */
export const setDesignCents = (set, include, designCatalog) => DESIGN_KINDS.reduce((sum, { kind, field }) => {
  if (!include[kind]) return sum;
  const catalog = designCatalog[kind];
  return sum + set[field].reduce((kindSum, tag) => (
    kindSum + (QUANTITY_PATTERN.test(tag.quantity) ? Number(tag.quantity) : 0) * designCentsOf(catalog, tag.id)
  ), 0);
}, 0);

/**
 * The price for one piece of a block, in cents (null = not set): the sub
 * type's, or the cloth's own for BASE_BLOCK.
 */
export const blockUnitCents = (clothType, blockKey) => {
  if (blockKey === BASE_BLOCK) return priceToCents(clothType.price);
  const subType = clothType.subTypes.find((s) => s._id === blockKey);
  return priceToCents(subType?.price);
};

/**
 * A block's figures:
 *   quantity        - pieces in all its sets
 *   clothCents      - quantity x the price for one piece
 *   designCents     - the tagged designs' share
 *   calculatedCents - clothCents + designCents
 *   amountCents     - the typed amount when there is one (an invalid one
 *                     counts as 0), else calculatedCents
 *   overridden      - an amount was typed over the calculated one
 */
export const blockSummary = (block, unitCents, include, designCatalog) => {
  let quantity = 0;
  let designCents = 0;
  block.sets.forEach((set) => {
    quantity += setQuantity(set);
    designCents += setDesignCents(set, include, designCatalog);
  });
  const clothCents = quantity * (unitCents ?? 0);
  const calculatedCents = clothCents + designCents;
  const overridden = block.amount !== null;
  const amountCents = overridden ? (priceTextToCents(block.amount) ?? 0) : calculatedCents;
  return { quantity, clothCents, designCents, calculatedCents, amountCents, overridden };
};

/** A cloth's total quantity and subtotal (cents): the sums of its blocks. */
export const sectionTotals = (section, clothType, include, designCatalog) => Object.entries(section.blocks)
  .reduce((totals, [blockKey, block]) => {
    const summary = blockSummary(block, blockUnitCents(clothType, blockKey), include, designCatalog);
    return { quantity: totals.quantity + summary.quantity, amountCents: totals.amountCents + summary.amountCents };
  }, { quantity: 0, amountCents: 0 });

/** Message for a block's typed amount, or '' (also '' while it is calculated). */
export const validateBlockAmount = (block, limits) => {
  if (block.amount === null) return '';
  const text = block.amount.trim();
  if (!text) return 'Enter the amount, or reset it to the calculated one.';
  const cents = priceTextToCents(text);
  if (cents === null) return 'Enter a valid amount (e.g. 1250 or 1250.50).';
  if (cents < Math.round(limits.amountMin * 100)) return `Amount cannot be below ${limits.amountMin}.`;
  if (cents > Math.round(limits.amountMax * 100)) return `Amount must be at most ${limits.amountMax}.`;
  return '';
};

/**
 * { quantity?, description?, embroideries?, makkhis? } messages for one set.
 * Tags of a kind the section does not include are not checked.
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

/** Whether the block's amount or any of its sets has a problem to fix. */
export const blockHasErrors = (block, limits, include = NO_DESIGNS) => validateBlockAmount(block, limits) !== ''
  || block.sets.some((set) => setHasErrors(set, limits, include));

/** Whether any block of the section has a problem to fix. */
export const sectionHasErrors = (section, limits, available = ALL_DESIGNS) => {
  const include = includedDesigns(section, available);
  return Object.values(section.blocks).some((block) => blockHasErrors(block, limits, include));
};
