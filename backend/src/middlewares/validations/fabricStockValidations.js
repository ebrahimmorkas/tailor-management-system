import Joi from 'joi';
import { sanitizeText } from './measurementMasterValidations.js';
import { rollSizeNumber } from './common/rollSizeValidations.js';
import { ROLL_SIZE_MAX } from '../../models/common/rollSize.js';
import { FABRIC_NAME_MAX_LENGTH } from '../../models/FabricMaster.js';
import {
    STOCK_ENTRY_TYPES,
    STOCK_REASONS,
    STOCK_NOTE_MAX_LENGTH,
    STOCK_ENTRY_ROLLS_MAX
} from '../../models/FabricStockEntry.js';

export const STOCK_SORT_OPTIONS = ['precedence', 'nameAsc', 'nameDesc', 'stockAsc', 'stockDesc', 'recentlyUpdated'];
export const STOCK_STATUS_FILTERS = ['all', 'A', 'I'];
export const STOCK_PAGE_SIZE_DEFAULT = 10;
export const STOCK_PAGE_SIZE_MAX = 100;
export const HISTORY_PAGE_SIZE_DEFAULT = 20;
export const HISTORY_PAGE_SIZE_MAX = 100;

// Hard cap on what is even looked at, before sanitizing.
const RAW_INPUT_MAX_LENGTH = 500;
// A browser clock a little ahead of the server's must not make "now" a
// future date.
const CLOCK_SKEW_MS = 5 * 60 * 1000;
const METERS_SCALE = 100;
const EPSILON = 1e-6;

// Built once at load time and reused by every request.

// Ids travel encoded (common.encodeId - base64url). The controller decodes
// them; this only rejects anything that cannot possibly be one.
const encodedId = (label) => Joi.string()
    .trim()
    .pattern(/^[A-Za-z0-9_-]{16,128}$/)
    .label(label)
    .messages({
        'string.base': '{{#label}} is invalid.',
        'string.empty': '{{#label}} is required.',
        'string.pattern.base': '{{#label}} is invalid.',
        'any.required': '{{#label}} is required.'
    });

// Meters with at most 2 decimals (e.g. 3.5), rounded so float noise never
// reaches the database.
const meters = (label, min) => Joi.number()
    .min(min)
    .max(ROLL_SIZE_MAX)
    .custom((value, helpers) => {
        const scaled = value * METERS_SCALE;
        if (Math.abs(scaled - Math.round(scaled)) > EPSILON) return helpers.error('meters.decimals');
        return Math.round(scaled) / METERS_SCALE;
    })
    .required()
    .label(label)
    .messages({
        'number.base': '{{#label}} must be a number of meters (e.g. 3.5).',
        'number.infinity': '{{#label}} must be a number of meters (e.g. 3.5).',
        'number.unsafe': `{{#label}} must be at most ${ROLL_SIZE_MAX}.`,
        'number.min': min > 0 ? '{{#label}} must be more than 0.' : '{{#label}} cannot be below 0.',
        'number.greater': '{{#label}} must be more than 0.',
        'number.max': `{{#label}} must be at most ${ROLL_SIZE_MAX}.`,
        'meters.decimals': '{{#label}} can have at most 2 decimals.',
        'any.required': '{{#label}} is required.'
    });

// Optional. Empty / only spaces = no note (null).
const note = Joi.string()
    .max(RAW_INPUT_MAX_LENGTH * 2)
    .allow('', null)
    .custom((value, helpers) => {
        const clean = sanitizeText(value);
        if (clean.length > STOCK_NOTE_MAX_LENGTH) return helpers.error('note.max');
        return clean || null;
    })
    .empty(['', null])
    .default(null)
    .label('Note')
    .messages({
        'string.base': '{{#label}} must be text.',
        'string.max': `{{#label}} must be at most ${STOCK_NOTE_MAX_LENGTH} characters long.`,
        'note.max': `{{#label}} must be at most ${STOCK_NOTE_MAX_LENGTH} characters long.`
    });

// When it happened: today or earlier (not before 2000). Missing = now.
const entryDate = Joi.date()
    .iso()
    .min('2000-01-01')
    .custom((value, helpers) => (value.getTime() > Date.now() + CLOCK_SKEW_MS ? helpers.error('entryDate.future') : value))
    .label('Date')
    .messages({
        'date.base': '{{#label}} must be a valid date.',
        'date.format': '{{#label}} must be a valid date.',
        'date.min': '{{#label}} is too far in the past.',
        'entryDate.future': '{{#label}} cannot be in the future.'
    });

const reasonOf = (type) => Joi.string()
    .valid(...STOCK_REASONS[type])
    .required()
    .label('Reason')
    .messages({
        'any.only': `{{#label}} must be one of: ${STOCK_REASONS[type].join(', ')}.`,
        'any.required': '{{#label}} is required.',
        'string.base': '{{#label}} is invalid.',
        'string.empty': '{{#label}} is required.'
    });

const rollLines = (lineSchema) => Joi.array()
    .items(lineSchema)
    .min(1)
    .max(STOCK_ENTRY_ROLLS_MAX)
    .unique('rollId')
    .required()
    .label('Rolls')
    .messages({
        'array.base': 'Pick at least one roll.',
        'array.min': 'Pick at least one roll.',
        'array.max': `One entry can change at most ${STOCK_ENTRY_ROLLS_MAX} rolls.`,
        'array.unique': 'A roll is listed twice.',
        'any.required': 'Pick at least one roll.'
    });

// /:id routes (the fabric)
export const fabricIdParamSchema = Joi.object({
    id: encodedId('Fabric id').required()
});

// GET /get-stock
export const listStockQuerySchema = Joi.object({
    page: Joi.number().integer().min(1).max(100000).default(1).label('Page')
        .messages({ 'number.base': '{{#label}} must be a number.' }),
    limit: Joi.number().integer().min(1).max(STOCK_PAGE_SIZE_MAX).default(STOCK_PAGE_SIZE_DEFAULT).label('Page size')
        .messages({ 'number.base': '{{#label}} must be a number.' }),
    // Case-insensitive "contains" search on the name AND the code.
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
    status: Joi.string().valid(...STOCK_STATUS_FILTERS).default('all').label('Status')
        .messages({ 'any.only': '{{#label}} must be one of: all, A (active), I (inactive).' }),
    // true = only fabrics below the low-stock level.
    lowStock: Joi.boolean().truthy('1').falsy('0').default(false).label('Low stock')
        .messages({ 'boolean.base': '{{#label}} must be true or false.' }),
    sortBy: Joi.string().valid(...STOCK_SORT_OPTIONS).default('precedence').label('Sort')
        .messages({ 'any.only': `{{#label}} must be one of: ${STOCK_SORT_OPTIONS.join(', ')}.` })
});

// GET /get-rolls/:id
export const rollsQuerySchema = Joi.object({
    // true = also the most recent used-up rolls (to adjust a mistake).
    includeFinished: Joi.boolean().truthy('1').falsy('0').default(false).label('Show used-up rolls')
        .messages({ 'boolean.base': '{{#label}} must be true or false.' })
});

// POST /increase-stock/:id  { rollSize, rolls, reason, note?, entryDate? }
export const increaseStockSchema = Joi.object({
    rollSize: rollSizeNumber('Roll size').required(),
    rolls: Joi.number()
        .integer()
        .min(1)
        .max(STOCK_ENTRY_ROLLS_MAX)
        .required()
        .label('Number of rolls')
        .messages({
            'number.base': '{{#label}} must be a number.',
            'number.integer': '{{#label}} must be a whole number.',
            'number.min': '{{#label}} must be at least 1.',
            'number.max': `{{#label}} must be at most ${STOCK_ENTRY_ROLLS_MAX} in one entry.`,
            'number.unsafe': `{{#label}} must be at most ${STOCK_ENTRY_ROLLS_MAX} in one entry.`,
            'any.required': '{{#label}} is required.'
        }),
    reason: reasonOf('increase'),
    note,
    entryDate
});

// POST /decrease-stock/:id  { lines: [{ rollId, meters }], reason, note?, entryDate? }
// meters = what is cut from that roll (its remaining meters = the whole roll).
export const decreaseStockSchema = Joi.object({
    lines: rollLines(Joi.object({
        rollId: encodedId('Roll').required(),
        meters: meters('Meters to take', 0).greater(0)
    }).messages({ 'object.base': 'Each roll must have an id and the meters to take.' })),
    reason: reasonOf('decrease'),
    note,
    entryDate
});

// POST /adjust-stock/:id  { lines: [{ rollId, remainingMeters }], note?, entryDate? }
// remainingMeters = the counted meters now in that roll (0 .. roll size).
export const adjustStockSchema = Joi.object({
    lines: rollLines(Joi.object({
        rollId: encodedId('Roll').required(),
        remainingMeters: meters('Meters left', 0)
    }).messages({ 'object.base': 'Each roll must have an id and the meters left.' })),
    note,
    entryDate
});

// GET /get-stock-history
export const stockHistoryQuerySchema = Joi.object({
    page: Joi.number().integer().min(1).max(100000).default(1).label('Page')
        .messages({ 'number.base': '{{#label}} must be a number.' }),
    limit: Joi.number().integer().min(1).max(HISTORY_PAGE_SIZE_MAX).default(HISTORY_PAGE_SIZE_DEFAULT).label('Page size')
        .messages({ 'number.base': '{{#label}} must be a number.' }),
    fabricId: encodedId('Fabric'),
    type: Joi.string().valid(...STOCK_ENTRY_TYPES).label('Type')
        .messages({ 'any.only': `{{#label}} must be one of: ${STOCK_ENTRY_TYPES.join(', ')}.` }),
    userId: encodedId('User'),
    // Entry-date range, both inclusive.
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
