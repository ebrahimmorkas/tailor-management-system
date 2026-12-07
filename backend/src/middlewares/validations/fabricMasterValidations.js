import Joi from 'joi';
import { sanitizeText } from './measurementMasterValidations.js';
import { precedenceField } from './common/precedenceValidations.js';
import { imageOrderField } from './common/recordImageValidations.js';
import { requiredPriceField } from './common/priceValidations.js';
import { rollSizeNumber } from './common/rollSizeValidations.js';
import {
    FABRIC_NAME_MIN_LENGTH,
    FABRIC_NAME_MAX_LENGTH,
    FABRIC_CODE_MIN_LENGTH,
    FABRIC_CODE_MAX_LENGTH,
    FABRIC_CODE_PATTERN,
    FABRIC_DESCRIPTION_MAX_LENGTH,
    FABRIC_OPENING_ROLLS_MAX,
    FABRIC_STOCK_ROWS_MAX
} from '../../models/FabricMaster.js';

export const FABRIC_SORT_OPTIONS = [
    'precedence', 'newest', 'oldest', 'nameAsc', 'nameDesc', 'codeAsc', 'codeDesc',
    'priceAsc', 'priceDesc', 'stockAsc', 'stockDesc', 'recentlyUpdated'
];
export const FABRIC_STATUS_FILTERS = ['all', 'A', 'I'];
export const FABRIC_PAGE_SIZE_DEFAULT = 10;
export const FABRIC_PAGE_SIZE_MAX = 100;

// Hard cap on what is even looked at, before sanitizing.
const RAW_INPUT_MAX_LENGTH = 500;
// Longest opening-stock JSON text even looked at: every row at full length
// ({"rollSize":1000000.00,"rolls":500},) - under 48 characters each.
const STOCK_JSON_MAX_LENGTH = FABRIC_STOCK_ROWS_MAX * 48 + 2;

// Built once at load time and reused by every request.

// Any characters, but never markup or invisible characters (sanitizeText),
// stored as cleaned.
const name = Joi.string()
    .max(RAW_INPUT_MAX_LENGTH)
    .custom((value, helpers) => {
        const clean = sanitizeText(value);
        if (clean.length < FABRIC_NAME_MIN_LENGTH) return helpers.error('fabricName.empty');
        if (clean.length > FABRIC_NAME_MAX_LENGTH) return helpers.error('fabricName.max');
        return clean;
    })
    .required()
    .label('Fabric name')
    .messages({
        'string.base': '{{#label}} must be text.',
        'string.empty': '{{#label}} is required.',
        'string.max': `{{#label}} must be at most ${FABRIC_NAME_MAX_LENGTH} characters long.`,
        'any.required': '{{#label}} is required.',
        'fabricName.empty': '{{#label}} must contain at least one visible character.',
        'fabricName.max': `{{#label}} must be at most ${FABRIC_NAME_MAX_LENGTH} characters long.`
    });

// Typed by the vendor; stored upper-cased. No spaces inside.
const code = Joi.string()
    .trim()
    .uppercase()
    .min(FABRIC_CODE_MIN_LENGTH)
    .max(FABRIC_CODE_MAX_LENGTH)
    .pattern(FABRIC_CODE_PATTERN)
    .required()
    .label('Code')
    .messages({
        'string.base': '{{#label}} must be text.',
        'string.empty': '{{#label}} is required.',
        'string.min': `{{#label}} must be at least ${FABRIC_CODE_MIN_LENGTH} character long.`,
        'string.max': `{{#label}} must be at most ${FABRIC_CODE_MAX_LENGTH} characters long.`,
        'string.pattern.base': '{{#label}} can contain only letters, numbers, - and _ (no spaces).',
        'any.required': '{{#label}} is required.'
    });

// Optional. Empty / only spaces = no description (null).
const description = Joi.string()
    .max(RAW_INPUT_MAX_LENGTH * 2)
    .allow('', null)
    .custom((value, helpers) => {
        const clean = sanitizeText(value);
        if (clean.length > FABRIC_DESCRIPTION_MAX_LENGTH) return helpers.error('description.max');
        return clean || null;
    })
    .empty(['', null])
    .default(null)
    .label('Description')
    .messages({
        'string.base': '{{#label}} must be text.',
        'string.max': `{{#label}} must be at most ${FABRIC_DESCRIPTION_MAX_LENGTH} characters long.`,
        'description.max': `{{#label}} must be at most ${FABRIC_DESCRIPTION_MAX_LENGTH} characters long.`
    });

// Price of one meter; 0 allowed. Multipart sends it as text.
const pricePerMeter = requiredPriceField('Price per meter');

// One opening-stock row: { rollSize, rolls } = that many FULL rolls of that
// size. Whether rollSize is one of the vendor's sizes is checked by the
// service (it needs the settings).
const stockRowSchema = Joi.object({
    rollSize: rollSizeNumber('Roll size').required(),
    rolls: Joi.number()
        .integer()
        .min(0)
        .max(FABRIC_OPENING_ROLLS_MAX)
        .required()
        .label('Number of rolls')
        .messages({
            'number.base': '{{#label}} must be a number.',
            'number.integer': '{{#label}} must be a whole number.',
            'number.min': '{{#label}} cannot be below 0.',
            'number.max': `{{#label}} must be at most ${FABRIC_OPENING_ROLLS_MAX} per size.`,
            'number.unsafe': `{{#label}} must be at most ${FABRIC_OPENING_ROLLS_MAX} per size.`,
            'any.required': '{{#label}} is required.'
        })
}).messages({ 'object.base': 'Each stock row must have a roll size and a number of rolls.' });

const stockListSchema = Joi.array()
    .items(stockRowSchema)
    .max(FABRIC_STOCK_ROWS_MAX)
    .unique('rollSize')
    .required();

/**
 * Opening stock: a JSON array of { rollSize, rolls } - it arrives as text in a
 * multipart form, e.g. '[{"rollSize":30,"rolls":10},{"rollSize":55,"rolls":4}]'.
 * Empty text / '[]' = no stock. One row per roll size.
 * Validated value: the array.
 */
const stock = Joi.string()
    .max(STOCK_JSON_MAX_LENGTH)
    .empty('')
    .custom((value, helpers) => {
        let parsed;
        try {
            parsed = JSON.parse(value);
        } catch {
            return helpers.error('stock.json');
        }
        const { error, value: rows } = stockListSchema.validate(parsed, { abortEarly: true, convert: true, errors: { wrap: { label: false } } });
        if (error) {
            const detail = error.details[0];
            if (detail.type === 'array.unique') return helpers.error('stock.unique', { size: detail.context?.value?.rollSize });
            if (detail.type === 'array.max') return helpers.error('stock.max');
            if (detail.type === 'array.base') return helpers.error('stock.json');
            // Row n (1-based) + the row-level message.
            const row = typeof detail.path[0] === 'number' ? detail.path[0] + 1 : null;
            return helpers.error('stock.row', { row, reason: detail.message.replace(/"/g, '') });
        }
        return rows;
    })
    .default([])
    .label('Stock')
    .messages({
        'string.base': '{{#label}} is invalid.',
        'string.max': '{{#label}} has too many rows.',
        'stock.json': '{{#label}} is invalid. Please reload and try again.',
        'stock.max': `{{#label}} can have at most ${FABRIC_STOCK_ROWS_MAX} rows.`,
        'stock.unique': 'Each roll size can appear only once in the stock ({{#size}} m is repeated).',
        'stock.row': 'Stock row {{#row}}: {{#reason}}'
    });

// Ids travel encoded (common.encodeId - base64url). The controller decodes
// them; this only rejects anything that cannot possibly be one.
const encodedId = Joi.string()
    .trim()
    .pattern(/^[A-Za-z0-9_-]{16,128}$/)
    .required()
    .label('Fabric id')
    .messages({
        'string.base': '{{#label}} is invalid.',
        'string.empty': '{{#label}} is required.',
        'string.pattern.base': '{{#label}} is invalid.',
        'any.required': '{{#label}} is required.'
    });

// POST /create-fabric  multipart: { name, code, pricePerMeter, description?, stock?, precedence?, imageOrder? }
// + files in "images" (no precedence / past the end = last). stock = the
// opening stock (full rolls per size) - recorded as the "Opening" entry of
// the fabric's stock history.
export const createFabricSchema = Joi.object({
    name,
    code,
    description,
    pricePerMeter,
    stock,
    precedence: precedenceField('Precedence'),
    imageOrder: imageOrderField
});

// PUT /update-fabric/:id  same fields WITHOUT stock - stock only changes
// through Fabric Stock (a stock field sent here is dropped). The whole record
// is sent (a missing description = cleared); no precedence = keep its place;
// no imageOrder = keep the images and add the new ones after them.
export const updateFabricSchema = Joi.object({
    name,
    code,
    description,
    pricePerMeter,
    precedence: precedenceField('Precedence'),
    imageOrder: imageOrderField
});

// /:id routes
export const fabricIdParamSchema = Joi.object({
    id: encodedId
});

// GET /get-fabrics
export const listFabricsQuerySchema = Joi.object({
    page: Joi.number().integer().min(1).max(100000).default(1).label('Page')
        .messages({ 'number.base': '{{#label}} must be a number.' }),
    limit: Joi.number().integer().min(1).max(FABRIC_PAGE_SIZE_MAX).default(FABRIC_PAGE_SIZE_DEFAULT).label('Page size')
        .messages({ 'number.base': '{{#label}} must be a number.' }),
    // Case-insensitive "contains" search on the name AND the code. Empty = no search.
    search: Joi.string()
        .max(RAW_INPUT_MAX_LENGTH)
        .allow('')
        .custom((value, helpers) => {
            const clean = sanitizeText(value);
            if (clean.length > FABRIC_NAME_MAX_LENGTH) return helpers.error('string.max', { limit: FABRIC_NAME_MAX_LENGTH });
            return clean;
        })
        .default('')
        .label('Search')
        .messages({ 'string.max': `{{#label}} must be at most ${FABRIC_NAME_MAX_LENGTH} characters long.` }),
    status: Joi.string().valid(...FABRIC_STATUS_FILTERS).default('all').label('Status')
        .messages({ 'any.only': '{{#label}} must be one of: all, A (active), I (inactive).' }),
    sortBy: Joi.string().valid(...FABRIC_SORT_OPTIONS).default('precedence').label('Sort')
        .messages({ 'any.only': `{{#label}} must be one of: ${FABRIC_SORT_OPTIONS.join(', ')}.` }),
    // Created-date range, both inclusive.
    fromDate: Joi.date().iso().min('2000-01-01').label('From date')
        .messages({ 'date.format': '{{#label}} must be a valid ISO date.', 'date.base': '{{#label}} must be a valid date.' }),
    toDate: Joi.date().iso()
        .when('fromDate', { is: Joi.exist(), then: Joi.date().min(Joi.ref('fromDate')) })
        .label('To date')
        .messages({
            'date.format': '{{#label}} must be a valid ISO date.',
            'date.base': '{{#label}} must be a valid date.',
            'date.min': '{{#label}} cannot be before From date.'
        })
});
