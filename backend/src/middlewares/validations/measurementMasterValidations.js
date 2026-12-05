import Joi from 'joi';
import { precedenceField } from './common/precedenceValidations.js';
import { imageOrderField } from './common/recordImageValidations.js';
import {
    MEASUREMENT_NAME_MIN_LENGTH,
    MEASUREMENT_NAME_MAX_LENGTH,
    MEASUREMENT_CODE_MIN_LENGTH,
    MEASUREMENT_CODE_MAX_LENGTH,
    MEASUREMENT_CODE_PATTERN,
    MEASUREMENT_DESCRIPTION_MAX_LENGTH
} from '../../models/MeasurementMaster.js';

export const MEASUREMENT_SORT_OPTIONS = ['precedence', 'newest', 'oldest', 'nameAsc', 'nameDesc', 'codeAsc', 'codeDesc', 'recentlyUpdated'];
export const MEASUREMENT_STATUS_FILTERS = ['all', 'A', 'I'];
export const MEASUREMENT_PAGE_SIZE_DEFAULT = 10;
export const MEASUREMENT_PAGE_SIZE_MAX = 100;

// Hard cap on what is even looked at, before sanitizing (a 1 MB body of
// spaces must not reach the regexes below).
const RAW_INPUT_MAX_LENGTH = 500;

// C0/C1 control characters, zero-width and bidi-override characters - invisible
// characters used to spoof names or break the UI.
// eslint-disable-next-line no-control-regex
const INVISIBLE_CHARS = /[\u0000-\u001F\u007F-\u009F­​-‏‪-‮⁠-⁤⁦-⁩﻿]/g;
const HTML_TAGS = /<[^>]*>/g;
const ANGLE_BRACKETS = /[<>]/g;
const WHITESPACE_RUNS = /\s+/g;

// Any characters are allowed in a name, but never markup or invisible
// characters: Unicode-normalized, tags and stray < > removed, whitespace
// collapsed. Applied to the value itself, so what is stored is the clean one.
export const sanitizeText = (value) => value
    .normalize('NFKC')
    .replace(INVISIBLE_CHARS, '')
    .replace(HTML_TAGS, '')
    .replace(ANGLE_BRACKETS, '')
    .replace(WHITESPACE_RUNS, ' ')
    .trim();

// Built once at load time and reused by every request.

// Any characters, but never markup or invisible characters (sanitizeText),
// stored as cleaned.
const name = Joi.string()
    .max(RAW_INPUT_MAX_LENGTH)
    .custom((value, helpers) => {
        const clean = sanitizeText(value);
        if (clean.length < MEASUREMENT_NAME_MIN_LENGTH) return helpers.error('measurementName.empty');
        if (clean.length > MEASUREMENT_NAME_MAX_LENGTH) return helpers.error('measurementName.max');
        return clean;
    })
    .required()
    .label('Measurement name')
    .messages({
        'string.base': '{{#label}} must be text.',
        'string.empty': '{{#label}} is required.',
        'string.max': `{{#label}} must be at most ${MEASUREMENT_NAME_MAX_LENGTH} characters long.`,
        'any.required': '{{#label}} is required.',
        'measurementName.empty': '{{#label}} must contain at least one visible character.',
        'measurementName.max': `{{#label}} must be at most ${MEASUREMENT_NAME_MAX_LENGTH} characters long.`
    });

// Typed by the vendor; stored upper-cased. No spaces inside.
const code = Joi.string()
    .trim()
    .uppercase()
    .min(MEASUREMENT_CODE_MIN_LENGTH)
    .max(MEASUREMENT_CODE_MAX_LENGTH)
    .pattern(MEASUREMENT_CODE_PATTERN)
    .required()
    .label('Code')
    .messages({
        'string.base': '{{#label}} must be text.',
        'string.empty': '{{#label}} is required.',
        'string.min': `{{#label}} must be at least ${MEASUREMENT_CODE_MIN_LENGTH} character long.`,
        'string.max': `{{#label}} must be at most ${MEASUREMENT_CODE_MAX_LENGTH} characters long.`,
        'string.pattern.base': '{{#label}} can contain only letters, numbers, - and _ (no spaces).',
        'any.required': '{{#label}} is required.'
    });

// Optional. Empty / only spaces = no description (null).
const description = Joi.string()
    .max(RAW_INPUT_MAX_LENGTH * 2)
    .allow('', null)
    .custom((value, helpers) => {
        const clean = sanitizeText(value);
        if (clean.length > MEASUREMENT_DESCRIPTION_MAX_LENGTH) return helpers.error('description.max');
        return clean || null;
    })
    .empty(['', null])
    .default(null)
    .label('Description')
    .messages({
        'string.base': '{{#label}} must be text.',
        'string.max': `{{#label}} must be at most ${MEASUREMENT_DESCRIPTION_MAX_LENGTH} characters long.`,
        'description.max': `{{#label}} must be at most ${MEASUREMENT_DESCRIPTION_MAX_LENGTH} characters long.`
    });

// Ids travel encoded (common.encodeId - base64url). The controller decodes
// them; this only rejects anything that cannot possibly be one.
const encodedId = Joi.string()
    .trim()
    .pattern(/^[A-Za-z0-9_-]{16,128}$/)
    .required()
    .label('Measurement id')
    .messages({
        'string.base': '{{#label}} is invalid.',
        'string.empty': '{{#label}} is required.',
        'string.pattern.base': '{{#label}} is invalid.',
        'any.required': '{{#label}} is required.'
    });

// POST /create-measurement  multipart: { name, code, description?, precedence?, imageOrder? }
// + files in "images" (no precedence / past the end = last)
export const createMeasurementSchema = Joi.object({
    name,
    code,
    description,
    precedence: precedenceField('Precedence'),
    imageOrder: imageOrderField
});

// PUT /update-measurement/:id  multipart: { name, code, description?, precedence?, imageOrder? }
// + new files in "images". The whole record is sent (a missing description =
// cleared); no precedence = keep its place; no imageOrder = keep the images
// and add the new ones after them.
export const updateMeasurementSchema = Joi.object({
    name,
    code,
    description,
    precedence: precedenceField('Precedence'),
    imageOrder: imageOrderField
});

// /:id routes
export const measurementIdParamSchema = Joi.object({
    id: encodedId
});

// GET /get-measurements
export const listMeasurementsQuerySchema = Joi.object({
    page: Joi.number().integer().min(1).max(100000).default(1).label('Page')
        .messages({ 'number.base': '{{#label}} must be a number.' }),
    limit: Joi.number().integer().min(1).max(MEASUREMENT_PAGE_SIZE_MAX).default(MEASUREMENT_PAGE_SIZE_DEFAULT).label('Page size')
        .messages({ 'number.base': '{{#label}} must be a number.' }),
    // Case-insensitive "contains" search on the name AND the code. Empty = no search.
    search: Joi.string()
        .max(RAW_INPUT_MAX_LENGTH)
        .allow('')
        .custom((value, helpers) => {
            const clean = sanitizeText(value);
            if (clean.length > MEASUREMENT_NAME_MAX_LENGTH) return helpers.error('string.max', { limit: MEASUREMENT_NAME_MAX_LENGTH });
            return clean;
        })
        .default('')
        .label('Search')
        .messages({ 'string.max': `{{#label}} must be at most ${MEASUREMENT_NAME_MAX_LENGTH} characters long.` }),
    status: Joi.string().valid(...MEASUREMENT_STATUS_FILTERS).default('all').label('Status')
        .messages({ 'any.only': '{{#label}} must be one of: all, A (active), I (inactive).' }),
    sortBy: Joi.string().valid(...MEASUREMENT_SORT_OPTIONS).default('precedence').label('Sort')
        .messages({ 'any.only': `{{#label}} must be one of: ${MEASUREMENT_SORT_OPTIONS.join(', ')}.` }),
    // Created-date range, both inclusive. The frontend sends the start of the
    // "from" day and the end of the "to" day in the vendor's timezone.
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
