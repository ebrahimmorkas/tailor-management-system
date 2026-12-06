// A money value on a master record (Types of Clothes, sub types, Embroidery,
// Makkhi): a plain number in the vendor's currency, 0 or more, at most two
// decimals. The Joi side lives in middlewares/validations/common/priceValidations.js.
//
// Spread into a schema definition:
//   new mongoose.Schema({ ...ownFields, price: priceField({ required: true }), ...auditFields })

export const PRICE_MIN = 0;
export const PRICE_MAX = 9999999.99;
export const PRICE_DECIMALS = 2;

/**
 * @param {Object} [options]
 * @param {boolean} [options.required=false] - required = a record cannot be
 *   saved without one; optional = null means "no price set".
 */
export const priceField = ({ required = false } = {}) => ({
    type: Number,
    min: PRICE_MIN,
    max: PRICE_MAX,
    default: null,
    ...(required ? { required: true } : {})
});
