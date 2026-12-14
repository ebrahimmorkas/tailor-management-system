import Joi from 'joi';
import { sanitizeText } from './measurementMasterValidations.js';
import { precedenceField } from './common/precedenceValidations.js';
import {
    WORK_NAME_MIN_LENGTH,
    WORK_NAME_MAX_LENGTH,
    WORK_DESCRIPTION_MAX_LENGTH,
    WORK_LOCATION_VALUES,
    DEFAULT_WORK_LOCATION
} from '../../models/WorkMaster.js';

export const WORK_SORT_OPTIONS = ['precedence', 'newest', 'oldest', 'nameAsc', 'nameDesc', 'recentlyUpdated'];
export const WORK_STATUS_FILTERS = ['all', 'A', 'I'];
export const WORK_LOCATION_FILTERS = ['all', ...WORK_LOCATION_VALUES];
export const WORK_PAGE_SIZE_DEFAULT = 10;
export const WORK_PAGE_SIZE_MAX = 100;

// Hard cap on what is even looked at, before sanitizing.
const RAW_INPUT_MAX_LENGTH = 500;
// Encoded ids (common.encodeId - base64url).
const ENCODED_ID_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;
const LOCATION_LABELS = 'IN_HOUSE (In House) or OUT_HOUSE (Out House)';

// Built once at load time and reused by every request.

// Any characters, but never markup or invisible characters (sanitizeText),
// stored as cleaned.
const name = Joi.string()
    .max(RAW_INPUT_MAX_LENGTH)
    .custom((value, helpers) => {
        const clean = sanitizeText(value);
        if (clean.length < WORK_NAME_MIN_LENGTH) return helpers.error('workName.empty');
        if (clean.length > WORK_NAME_MAX_LENGTH) return helpers.error('workName.max');
        return clean;
    })
    .required()
    .label('Work name')
    .messages({
        'string.base': '{{#label}} must be text.',
        'string.empty': '{{#label}} is required.',
        'string.max': `{{#label}} must be at most ${WORK_NAME_MAX_LENGTH} characters long.`,
        'any.required': '{{#label}} is required.',
        'workName.empty': '{{#label}} must contain at least one visible character.',
        'workName.max': `{{#label}} must be at most ${WORK_NAME_MAX_LENGTH} characters long.`
    });

// Optional. Empty / only spaces = no description (null).
const description = Joi.string()
    .max(RAW_INPUT_MAX_LENGTH * 2)
    .allow('', null)
    .custom((value, helpers) => {
        const clean = sanitizeText(value);
        if (clean.length > WORK_DESCRIPTION_MAX_LENGTH) return helpers.error('description.max');
        return clean || null;
    })
    .empty(['', null])
    .default(null)
    .label('Description')
    .messages({
        'string.base': '{{#label}} must be text.',
        'string.max': `{{#label}} must be at most ${WORK_DESCRIPTION_MAX_LENGTH} characters long.`,
        'description.max': `{{#label}} must be at most ${WORK_DESCRIPTION_MAX_LENGTH} characters long.`
    });

// In House / Out House. Missing = In House.
const workLocation = Joi.string()
    .trim()
    .uppercase()
    .valid(...WORK_LOCATION_VALUES)
    .default(DEFAULT_WORK_LOCATION)
    .label('Work location')
    .messages({
        'string.base': '{{#label}} must be text.',
        'string.empty': `{{#label}} must be ${LOCATION_LABELS}.`,
        'any.only': `{{#label}} must be ${LOCATION_LABELS}.`
    });

// Ids travel encoded. The controller decodes them; this only rejects
// anything that cannot possibly be one.
const encodedId = Joi.string()
    .trim()
    .pattern(ENCODED_ID_PATTERN)
    .required()
    .label('Work id')
    .messages({
        'string.base': '{{#label}} is invalid.',
        'string.empty': '{{#label}} is required.',
        'string.pattern.base': '{{#label}} is invalid.',
        'any.required': '{{#label}} is required.'
    });

// POST /create-work  { name, description?, workLocation?, precedence? }
// (no precedence / past the end = last; no workLocation = In House)
export const createWorkSchema = Joi.object({
    name,
    description,
    workLocation,
    precedence: precedenceField('Precedence')
});

// PUT /update-work/:id  { name, description?, workLocation, precedence? }
// The whole record is sent (a missing description = cleared); no precedence =
// keep its place. Status has its own routes.
export const updateWorkSchema = Joi.object({
    name,
    description,
    workLocation: workLocation.required().messages({ 'any.required': '{{#label}} is required.' }),
    precedence: precedenceField('Precedence')
});

// /:id routes
export const workIdParamSchema = Joi.object({
    id: encodedId
});

// GET /get-works
export const listWorksQuerySchema = Joi.object({
    page: Joi.number().integer().min(1).max(100000).default(1).label('Page')
        .messages({
            'number.base': '{{#label}} must be a number.',
            'number.integer': '{{#label}} must be a whole number.',
            'number.min': '{{#label}} must be 1 or more.',
            'number.max': '{{#label}} is too large.'
        }),
    limit: Joi.number().integer().min(1).max(WORK_PAGE_SIZE_MAX).default(WORK_PAGE_SIZE_DEFAULT).label('Page size')
        .messages({
            'number.base': '{{#label}} must be a number.',
            'number.integer': '{{#label}} must be a whole number.',
            'number.min': '{{#label}} must be 1 or more.',
            'number.max': `{{#label}} must be at most ${WORK_PAGE_SIZE_MAX}.`
        }),
    // Case-insensitive "contains" search on the name. Empty = no search.
    search: Joi.string()
        .max(RAW_INPUT_MAX_LENGTH)
        .allow('')
        .custom((value, helpers) => {
            const clean = sanitizeText(value);
            if (clean.length > WORK_NAME_MAX_LENGTH) return helpers.error('string.max', { limit: WORK_NAME_MAX_LENGTH });
            return clean;
        })
        .default('')
        .label('Search')
        .messages({
            'string.base': '{{#label}} must be text.',
            'string.max': `{{#label}} must be at most ${WORK_NAME_MAX_LENGTH} characters long.`
        }),
    status: Joi.string().valid(...WORK_STATUS_FILTERS).default('all').label('Status')
        .messages({ 'any.only': '{{#label}} must be one of: all, A (active), I (inactive).' }),
    workLocation: Joi.string().valid(...WORK_LOCATION_FILTERS).default('all').label('Work location')
        .messages({ 'any.only': `{{#label}} must be one of: all, ${LOCATION_LABELS}.` }),
    sortBy: Joi.string().valid(...WORK_SORT_OPTIONS).default('precedence').label('Sort')
        .messages({ 'any.only': `{{#label}} must be one of: ${WORK_SORT_OPTIONS.join(', ')}.` }),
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
