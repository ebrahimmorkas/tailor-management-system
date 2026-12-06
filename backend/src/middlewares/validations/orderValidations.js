import Joi from 'joi';
import { CUSTOMER_EMAIL_MAX_LENGTH } from '../../models/Customer.js';
import { sanitizeText } from './measurementMasterValidations.js';
import { CUSTOMER_SEARCH_MODES, createCustomerSchema } from './customerValidations.js';

// What one order item may hold. A sub type (or a cloth without sub types) has
// 1..measurementSetsMax measurement sets, each with its own quantity,
// measurements, description and Embroidery / Makkhi tags, and ONE amount for
// the whole sub type. The amount is worked out from the masters' prices
// (pieces x sub type price + tagged pieces x design price) and can be typed
// over. The Create Order screen gets these from get-order-form-data (one
// source of truth); the order's own body schema will use them once orders are
// saved. A cloth's quantity / subtotal are sums of its sub types.
export const ORDER_LIMITS = Object.freeze({
    // Different measurements within one sub type (e.g. 2 kurtas one size, 1 another).
    measurementSetsMax: 20,
    // Free text (e.g. "32", "32½", "32/34"), optional.
    measurementValueMaxLength: 50,
    // Optional free text per measurement set.
    descriptionMaxLength: 1000,
    // Embroidery / Makkhi tagged on one set, each kind counted on its own.
    // A tag's quantity is how many of the set's pieces use it (a piece has
    // at most one of each), so a kind's tags add up to at most the set's
    // quantity.
    designTagsMax: 20,
    // Required, whole number.
    quantityMin: 1,
    quantityMax: 9999,
    // A sub type's amount (calculated, or typed over): up to 2 decimals. Far
    // above one master price - it covers many pieces plus their designs.
    amountMin: 0,
    amountMax: 9999999999.99,
    amountDecimals: 2
});

export const ORDER_CUSTOMER_PICKER_LIMIT_DEFAULT = 10;
export const ORDER_CUSTOMER_PICKER_LIMIT_MAX = 20;

// Hard cap on what is even looked at, before sanitizing.
const RAW_TEXT_MAX_LENGTH = 300;
const SEARCH_MAX_LENGTH = CUSTOMER_EMAIL_MAX_LENGTH;

// GET /search-customers - matched like the Customers list search (name,
// phone, WhatsApp, email, ITS when shown, bill number); active customers only.
export const searchOrderCustomersQuerySchema = Joi.object({
    search: Joi.string()
        .max(RAW_TEXT_MAX_LENGTH)
        .allow('')
        .custom((value, helpers) => {
            const clean = sanitizeText(value);
            if (clean.length > SEARCH_MAX_LENGTH) return helpers.error('string.max', { limit: SEARCH_MAX_LENGTH });
            return clean;
        })
        .default('')
        .label('Search')
        .messages({
            'string.base': '{{#label}} must be text.',
            'string.max': `{{#label}} must be at most ${SEARCH_MAX_LENGTH} characters long.`
        }),
    searchMode: Joi.string().valid(...CUSTOMER_SEARCH_MODES).default('startsWith').label('Search mode')
        .messages({ 'any.only': '{{#label}} must be startsWith or contains.' }),
    limit: Joi.number()
        .integer()
        .min(1)
        .max(ORDER_CUSTOMER_PICKER_LIMIT_MAX)
        .default(ORDER_CUSTOMER_PICKER_LIMIT_DEFAULT)
        .label('Limit')
        .messages({
            'number.base': '{{#label}} must be a number.',
            'number.integer': '{{#label}} must be a whole number.',
            'number.min': '{{#label}} must be at least 1.',
            'number.max': `{{#label}} must be at most ${ORDER_CUSTOMER_PICKER_LIMIT_MAX}.`
        })
});

// POST /create-customer - exactly the Customers module's rules.
export const createOrderCustomerSchema = createCustomerSchema;
