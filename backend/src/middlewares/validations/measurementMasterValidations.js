import Joi from 'joi';
import { MEASUREMENT_NAME_MIN_LENGTH, MEASUREMENT_NAME_MAX_LENGTH } from '../../models/MeasurementMaster.js';
import { precedenceField } from './common/precedenceValidations.js';

export const MEASUREMENT_SORT_OPTIONS = ['precedence', 'newest', 'oldest', 'nameAsc', 'nameDesc', 'recentlyUpdated'];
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

const sanitizedName = (label) => Joi.string()
    .max(RAW_INPUT_MAX_LENGTH)
    .custom((value, helpers) => {
        const clean = sanitizeText(value);
        if (clean.length < MEASUREMENT_NAME_MIN_LENGTH) return helpers.error('measurementName.empty');
        if (clean.length > MEASUREMENT_NAME_MAX_LENGTH) return helpers.error('measurementName.max');
        return clean;
    })
    .required()
    .label(label)
    .messages({
        'string.base': '{{#label}} must be text.',
        'string.empty': '{{#label}} is required.',
        'string.max': `{{#label}} must be at most ${MEASUREMENT_NAME_MAX_LENGTH} characters long.`,
        'any.required': '{{#label}} is required.',
        'measurementName.empty': '{{#label}} must contain at least one visible character.',
        'measurementName.max': `{{#label}} must be at most ${MEASUREMENT_NAME_MAX_LENGTH} characters long.`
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

// POST /create-measurement  { name, precedence? }  (no precedence / past the end = last)
export const createMeasurementSchema = Joi.object({
    name: sanitizedName('Measurement name'),
    precedence: precedenceField('Precedence')
});

// PUT /update-measurement/:id  { name, precedence? }  (no precedence = keep its place)
export const updateMeasurementSchema = Joi.object({
    name: sanitizedName('Measurement name'),
    precedence: precedenceField('Precedence')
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
    // Case-insensitive "contains" search on the name. Empty = no search.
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
