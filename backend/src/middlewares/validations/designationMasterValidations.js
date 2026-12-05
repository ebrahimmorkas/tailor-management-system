import Joi from 'joi';
import { sanitizeText } from './measurementMasterValidations.js';
import { precedenceField } from './common/precedenceValidations.js';
import {
    DESIGNATION_NAME_MIN_LENGTH,
    DESIGNATION_NAME_MAX_LENGTH,
    DESIGNATION_CODE_MIN_LENGTH,
    DESIGNATION_CODE_MAX_LENGTH,
    DESIGNATION_CODE_PATTERN,
    DESIGNATION_DESCRIPTION_MAX_LENGTH
} from '../../models/DesignationMaster.js';

export const DESIGNATION_SORT_OPTIONS = ['precedence', 'newest', 'oldest', 'nameAsc', 'nameDesc', 'codeAsc', 'codeDesc', 'recentlyUpdated'];
export const DESIGNATION_STATUS_FILTERS = ['all', 'A', 'I'];
export const DESIGNATION_PAGE_SIZE_DEFAULT = 10;
export const DESIGNATION_PAGE_SIZE_MAX = 100;

// Hard cap on what is even looked at, before sanitizing.
const RAW_INPUT_MAX_LENGTH = 500;
// Encoded ids (common.encodeId - base64url).
const ENCODED_ID_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;

// Built once at load time and reused by every request.

// Any characters, but never markup or invisible characters (sanitizeText),
// stored as cleaned.
const name = Joi.string()
    .max(RAW_INPUT_MAX_LENGTH)
    .custom((value, helpers) => {
        const clean = sanitizeText(value);
        if (clean.length < DESIGNATION_NAME_MIN_LENGTH) return helpers.error('designationName.empty');
        if (clean.length > DESIGNATION_NAME_MAX_LENGTH) return helpers.error('designationName.max');
        return clean;
    })
    .required()
    .label('Designation name')
    .messages({
        'string.base': '{{#label}} must be text.',
        'string.empty': '{{#label}} is required.',
        'string.max': `{{#label}} must be at most ${DESIGNATION_NAME_MAX_LENGTH} characters long.`,
        'any.required': '{{#label}} is required.',
        'designationName.empty': '{{#label}} must contain at least one visible character.',
        'designationName.max': `{{#label}} must be at most ${DESIGNATION_NAME_MAX_LENGTH} characters long.`
    });

// Typed by the vendor; stored upper-cased. No spaces inside.
const code = Joi.string()
    .trim()
    .uppercase()
    .min(DESIGNATION_CODE_MIN_LENGTH)
    .max(DESIGNATION_CODE_MAX_LENGTH)
    .pattern(DESIGNATION_CODE_PATTERN)
    .required()
    .label('Designation code')
    .messages({
        'string.base': '{{#label}} must be text.',
        'string.empty': '{{#label}} is required.',
        'string.min': `{{#label}} must be at least ${DESIGNATION_CODE_MIN_LENGTH} character long.`,
        'string.max': `{{#label}} must be at most ${DESIGNATION_CODE_MAX_LENGTH} characters long.`,
        'string.pattern.base': '{{#label}} can contain only letters, numbers, - and _ (no spaces).',
        'any.required': '{{#label}} is required.'
    });

// Optional. Empty / only spaces = no description (null).
const description = Joi.string()
    .max(RAW_INPUT_MAX_LENGTH * 2)
    .allow('', null)
    .custom((value, helpers) => {
        const clean = sanitizeText(value);
        if (clean.length > DESIGNATION_DESCRIPTION_MAX_LENGTH) return helpers.error('description.max');
        return clean || null;
    })
    .empty(['', null])
    .default(null)
    .label('Description')
    .messages({
        'string.base': '{{#label}} must be text.',
        'string.max': `{{#label}} must be at most ${DESIGNATION_DESCRIPTION_MAX_LENGTH} characters long.`,
        'description.max': `{{#label}} must be at most ${DESIGNATION_DESCRIPTION_MAX_LENGTH} characters long.`
    });

// Ids travel encoded. The controller decodes them; this only rejects
// anything that cannot possibly be one.
const encodedId = Joi.string()
    .trim()
    .pattern(ENCODED_ID_PATTERN)
    .required()
    .label('Designation id')
    .messages({
        'string.base': '{{#label}} is invalid.',
        'string.empty': '{{#label}} is required.',
        'string.pattern.base': '{{#label}} is invalid.',
        'any.required': '{{#label}} is required.'
    });

// POST /create-designation  { name, code, description?, precedence? }
// (no precedence / past the end = last)
export const createDesignationSchema = Joi.object({
    name,
    code,
    description,
    precedence: precedenceField('Precedence')
});

// PUT /update-designation/:id  { name, code, description?, precedence? }
// The whole record is sent (a missing description = cleared); no precedence =
// keep its place. Status has its own routes.
export const updateDesignationSchema = Joi.object({
    name,
    code,
    description,
    precedence: precedenceField('Precedence')
});

// /:id routes
export const designationIdParamSchema = Joi.object({
    id: encodedId
});

// GET /get-designations
export const listDesignationsQuerySchema = Joi.object({
    page: Joi.number().integer().min(1).max(100000).default(1).label('Page')
        .messages({
            'number.base': '{{#label}} must be a number.',
            'number.integer': '{{#label}} must be a whole number.',
            'number.min': '{{#label}} must be 1 or more.',
            'number.max': '{{#label}} is too large.'
        }),
    limit: Joi.number().integer().min(1).max(DESIGNATION_PAGE_SIZE_MAX).default(DESIGNATION_PAGE_SIZE_DEFAULT).label('Page size')
        .messages({
            'number.base': '{{#label}} must be a number.',
            'number.integer': '{{#label}} must be a whole number.',
            'number.min': '{{#label}} must be 1 or more.',
            'number.max': `{{#label}} must be at most ${DESIGNATION_PAGE_SIZE_MAX}.`
        }),
    // Case-insensitive "contains" search on the name AND the code. Empty = no search.
    search: Joi.string()
        .max(RAW_INPUT_MAX_LENGTH)
        .allow('')
        .custom((value, helpers) => {
            const clean = sanitizeText(value);
            if (clean.length > DESIGNATION_NAME_MAX_LENGTH) return helpers.error('string.max', { limit: DESIGNATION_NAME_MAX_LENGTH });
            return clean;
        })
        .default('')
        .label('Search')
        .messages({
            'string.base': '{{#label}} must be text.',
            'string.max': `{{#label}} must be at most ${DESIGNATION_NAME_MAX_LENGTH} characters long.`
        }),
    status: Joi.string().valid(...DESIGNATION_STATUS_FILTERS).default('all').label('Status')
        .messages({ 'any.only': '{{#label}} must be one of: all, A (active), I (inactive).' }),
    sortBy: Joi.string().valid(...DESIGNATION_SORT_OPTIONS).default('precedence').label('Sort')
        .messages({ 'any.only': `{{#label}} must be one of: ${DESIGNATION_SORT_OPTIONS.join(', ')}.` }),
    // Created-date range, both inclusive.
    fromDate: Joi.date().iso().min('2000-01-01').label('From date')
        .messages({
            'date.format': '{{#label}} must be a valid ISO date.',
            'date.base': '{{#label}} must be a valid date.',
            'date.min': '{{#label}} is too far in the past.'
        }),
    toDate: Joi.date().iso()
        .when('fromDate', { is: Joi.exist(), then: Joi.date().min(Joi.ref('fromDate')) })
        .label('To date')
        .messages({
            'date.format': '{{#label}} must be a valid ISO date.',
            'date.base': '{{#label}} must be a valid date.',
            'date.min': '{{#label}} cannot be before From date.'
        })
});
