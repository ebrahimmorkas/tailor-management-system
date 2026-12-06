import Joi from 'joi';
import { PRICE_MIN, PRICE_MAX, PRICE_DECIMALS } from '../../../models/common/price.js';

// Prices as typed in a master form (JSON number / numeric text / multipart
// text): a finite number from PRICE_MIN to PRICE_MAX with at most
// PRICE_DECIMALS decimals. Stored rounded to exactly that many decimals so
// 0.1 + 0.2 style float noise never reaches the database.

const SCALE = 10 ** PRICE_DECIMALS;
// Float noise allowed when checking "at most 2 decimals" (450.1 * 100 = 45009.999...).
const EPSILON = 1e-6;

const MESSAGES = Object.freeze({
    'number.base': '{{#label}} must be a number (e.g. 450 or 450.50).',
    'number.infinity': '{{#label}} must be a number (e.g. 450 or 450.50).',
    'number.unsafe': `{{#label}} must be at most ${PRICE_MAX}.`,
    'number.min': `{{#label}} cannot be below ${PRICE_MIN}.`,
    'number.max': `{{#label}} must be at most ${PRICE_MAX}.`,
    'price.decimals': `{{#label}} can have at most ${PRICE_DECIMALS} decimals.`,
    'any.required': '{{#label}} is required.'
});

const basePrice = (label) => Joi.number()
    .min(PRICE_MIN)
    .max(PRICE_MAX)
    .custom((value, helpers) => {
        const scaled = value * SCALE;
        const rounded = Math.round(scaled);
        if (Math.abs(scaled - rounded) > EPSILON) return helpers.error('price.decimals');
        return rounded / SCALE;
    })
    .label(label)
    .messages(MESSAGES);

/** Must be sent; empty text counts as missing. */
export const requiredPriceField = (label = 'Price') => basePrice(label)
    .empty('')
    .required();

/** May be left out / empty / null - all stored as null ("no price set"). */
export const optionalPriceField = (label = 'Price') => basePrice(label)
    .empty(['', null])
    .default(null);
