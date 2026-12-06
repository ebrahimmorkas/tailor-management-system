import Joi from 'joi';
import { sanitizeText } from './measurementMasterValidations.js';
import { precedenceField } from './common/precedenceValidations.js';
import { imageOrderField } from './common/recordImageValidations.js';
import { requiredPriceField } from './common/priceValidations.js';
import {
    MAKKHI_NAME_MIN_LENGTH,
    MAKKHI_NAME_MAX_LENGTH,
    MAKKHI_CODE_MIN_LENGTH,
    MAKKHI_CODE_MAX_LENGTH,
    MAKKHI_CODE_PATTERN,
    MAKKHI_DESCRIPTION_MAX_LENGTH
} from '../../models/MakkhiMaster.js';

export const MAKKHI_SORT_OPTIONS = ['precedence', 'newest', 'oldest', 'nameAsc', 'nameDesc', 'codeAsc', 'codeDesc', 'recentlyUpdated'];
export const MAKKHI_STATUS_FILTERS = ['all', 'A', 'I'];
export const MAKKHI_PAGE_SIZE_DEFAULT = 10;
export const MAKKHI_PAGE_SIZE_MAX = 100;

// Hard cap on what is even looked at, before sanitizing.
const RAW_INPUT_MAX_LENGTH = 500;

// Built once at load time and reused by every request.

// Any characters, but never markup or invisible characters (sanitizeText),
// stored as cleaned.
const name = Joi.string()
    .max(RAW_INPUT_MAX_LENGTH)
    .custom((value, helpers) => {
        const clean = sanitizeText(value);
        if (clean.length < MAKKHI_NAME_MIN_LENGTH) return helpers.error('makkhiName.empty');
        if (clean.length > MAKKHI_NAME_MAX_LENGTH) return helpers.error('makkhiName.max');
        return clean;
    })
    .required()
    .label('Makkhi name')
    .messages({
        'string.base': '{{#label}} must be text.',
        'string.empty': '{{#label}} is required.',
        'string.max': `{{#label}} must be at most ${MAKKHI_NAME_MAX_LENGTH} characters long.`,
        'any.required': '{{#label}} is required.',
        'makkhiName.empty': '{{#label}} must contain at least one visible character.',
        'makkhiName.max': `{{#label}} must be at most ${MAKKHI_NAME_MAX_LENGTH} characters long.`
    });

// Typed by the vendor; stored upper-cased. No spaces inside.
const code = Joi.string()
    .trim()
    .uppercase()
    .min(MAKKHI_CODE_MIN_LENGTH)
    .max(MAKKHI_CODE_MAX_LENGTH)
    .pattern(MAKKHI_CODE_PATTERN)
    .required()
    .label('Code')
    .messages({
        'string.base': '{{#label}} must be text.',
        'string.empty': '{{#label}} is required.',
        'string.min': `{{#label}} must be at least ${MAKKHI_CODE_MIN_LENGTH} character long.`,
        'string.max': `{{#label}} must be at most ${MAKKHI_CODE_MAX_LENGTH} characters long.`,
        'string.pattern.base': '{{#label}} can contain only letters, numbers, - and _ (no spaces).',
        'any.required': '{{#label}} is required.'
    });

// Optional. Empty / only spaces = no description (null).
const description = Joi.string()
    .max(RAW_INPUT_MAX_LENGTH * 2)
    .allow('', null)
    .custom((value, helpers) => {
        const clean = sanitizeText(value);
        if (clean.length > MAKKHI_DESCRIPTION_MAX_LENGTH) return helpers.error('description.max');
        return clean || null;
    })
    .empty(['', null])
    .default(null)
    .label('Description')
    .messages({
        'string.base': '{{#label}} must be text.',
        'string.max': `{{#label}} must be at most ${MAKKHI_DESCRIPTION_MAX_LENGTH} characters long.`,
        'description.max': `{{#label}} must be at most ${MAKKHI_DESCRIPTION_MAX_LENGTH} characters long.`
    });

// Charge for one piece carrying this makkhi; multipart sends it as text.
const price = requiredPriceField('Price');

// Ids travel encoded (common.encodeId - base64url). The controller decodes
// them; this only rejects anything that cannot possibly be one.
const encodedId = Joi.string()
    .trim()
    .pattern(/^[A-Za-z0-9_-]{16,128}$/)
    .required()
    .label('Makkhi id')
    .messages({
        'string.base': '{{#label}} is invalid.',
        'string.empty': '{{#label}} is required.',
        'string.pattern.base': '{{#label}} is invalid.',
        'any.required': '{{#label}} is required.'
    });

// POST /create-makkhi  multipart: { name, code, price, description?, precedence?, imageOrder? }
// + files in "images" (no precedence / past the end = last)
export const createMakkhiSchema = Joi.object({
    name,
    code,
    description,
    price,
    precedence: precedenceField('Precedence'),
    imageOrder: imageOrderField
});

// PUT /update-makkhi/:id  multipart: { name, code, price, description?, precedence?, imageOrder? }
// + new files in "images". The whole record is sent (a missing description =
// cleared); no precedence = keep its place; no imageOrder = keep the images
// and add the new ones after them.
export const updateMakkhiSchema = Joi.object({
    name,
    code,
    description,
    price,
    precedence: precedenceField('Precedence'),
    imageOrder: imageOrderField
});

// /:id routes
export const makkhiIdParamSchema = Joi.object({
    id: encodedId
});

// GET /get-makkhis
export const listMakkhisQuerySchema = Joi.object({
    page: Joi.number().integer().min(1).max(100000).default(1).label('Page')
        .messages({ 'number.base': '{{#label}} must be a number.' }),
    limit: Joi.number().integer().min(1).max(MAKKHI_PAGE_SIZE_MAX).default(MAKKHI_PAGE_SIZE_DEFAULT).label('Page size')
        .messages({ 'number.base': '{{#label}} must be a number.' }),
    // Case-insensitive "contains" search on the name AND the code. Empty = no search.
    search: Joi.string()
        .max(RAW_INPUT_MAX_LENGTH)
        .allow('')
        .custom((value, helpers) => {
            const clean = sanitizeText(value);
            if (clean.length > MAKKHI_NAME_MAX_LENGTH) return helpers.error('string.max', { limit: MAKKHI_NAME_MAX_LENGTH });
            return clean;
        })
        .default('')
        .label('Search')
        .messages({ 'string.max': `{{#label}} must be at most ${MAKKHI_NAME_MAX_LENGTH} characters long.` }),
    status: Joi.string().valid(...MAKKHI_STATUS_FILTERS).default('all').label('Status')
        .messages({ 'any.only': '{{#label}} must be one of: all, A (active), I (inactive).' }),
    sortBy: Joi.string().valid(...MAKKHI_SORT_OPTIONS).default('precedence').label('Sort')
        .messages({ 'any.only': `{{#label}} must be one of: ${MAKKHI_SORT_OPTIONS.join(', ')}.` }),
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
