import Joi from 'joi';
import { sanitizeText } from './measurementMasterValidations.js';
import { precedenceField } from './common/precedenceValidations.js';
import {
    FLOW_NAME_MIN_LENGTH,
    FLOW_NAME_MAX_LENGTH,
    FLOW_CODE_MIN_LENGTH,
    FLOW_CODE_MAX_LENGTH,
    FLOW_CODE_PATTERN,
    FLOW_DESCRIPTION_MAX_LENGTH,
    FLOW_STEPS_MIN,
    FLOW_STEPS_HARD_MAX
} from '../../models/FlowMaster.js';

export const FLOW_SORT_OPTIONS = ['precedence', 'newest', 'oldest', 'nameAsc', 'nameDesc', 'codeAsc', 'codeDesc', 'recentlyUpdated'];
export const FLOW_STATUS_FILTERS = ['all', 'A', 'I'];
export const FLOW_PAGE_SIZE_DEFAULT = 10;
export const FLOW_PAGE_SIZE_MAX = 100;

// Hard cap on what is even looked at, before sanitizing.
const RAW_INPUT_MAX_LENGTH = 500;
// Ids travel encoded (common.encodeId - base64url). The controller decodes
// them; this only rejects anything that cannot possibly be one.
const ENCODED_ID_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;

// Built once at load time and reused by every request.

// Required free text, never markup or invisible characters (sanitizeText),
// stored as cleaned. errorPrefix keeps each field's custom error codes apart.
const sanitizedRequiredText = (label, minLength, maxLength, errorPrefix) => Joi.string()
    .max(RAW_INPUT_MAX_LENGTH)
    .custom((value, helpers) => {
        const clean = sanitizeText(value);
        if (clean.length < minLength) return helpers.error(`${errorPrefix}.empty`);
        if (clean.length > maxLength) return helpers.error(`${errorPrefix}.max`);
        return clean;
    })
    .required()
    .label(label)
    .messages({
        'string.base': '{{#label}} must be text.',
        'string.empty': '{{#label}} is required.',
        'string.max': `{{#label}} must be at most ${maxLength} characters long.`,
        'any.required': '{{#label}} is required.',
        [`${errorPrefix}.empty`]: '{{#label}} must contain at least one visible character.',
        [`${errorPrefix}.max`]: `{{#label}} must be at most ${maxLength} characters long.`
    });

const name = sanitizedRequiredText('Flow name', FLOW_NAME_MIN_LENGTH, FLOW_NAME_MAX_LENGTH, 'flowName');

// Typed by the vendor; stored upper-cased. No spaces inside.
const code = Joi.string()
    .trim()
    .uppercase()
    .min(FLOW_CODE_MIN_LENGTH)
    .max(FLOW_CODE_MAX_LENGTH)
    .pattern(FLOW_CODE_PATTERN)
    .required()
    .label('Code')
    .messages({
        'string.base': '{{#label}} must be text.',
        'string.empty': '{{#label}} is required.',
        'string.min': `{{#label}} must be at least ${FLOW_CODE_MIN_LENGTH} character long.`,
        'string.max': `{{#label}} must be at most ${FLOW_CODE_MAX_LENGTH} characters long.`,
        'string.pattern.base': '{{#label}} can contain only letters, numbers, - and _ (no spaces).',
        'any.required': '{{#label}} is required.'
    });

// Optional. Empty / only spaces = no description (null).
const description = Joi.string()
    .max(RAW_INPUT_MAX_LENGTH * 2)
    .allow('', null)
    .custom((value, helpers) => {
        const clean = sanitizeText(value);
        if (clean.length > FLOW_DESCRIPTION_MAX_LENGTH) return helpers.error('description.max');
        return clean || null;
    })
    .empty(['', null])
    .default(null)
    .label('Description')
    .messages({
        'string.base': '{{#label}} must be text.',
        'string.max': `{{#label}} must be at most ${FLOW_DESCRIPTION_MAX_LENGTH} characters long.`,
        'description.max': `{{#label}} must be at most ${FLOW_DESCRIPTION_MAX_LENGTH} characters long.`
    });

const isDefault = Joi.boolean()
    .default(false)
    .label('Default flow')
    .messages({ 'boolean.base': '{{#label}} must be true or false.' });

// The steps in order: [{ workId }] - each a Work Master work (encoded id),
// at least one, no work twice. The vendor's own maximum
// (CompanyMaster.numberOfStepsAllowedInFlow) and whether each work may be
// used are checked by the service; FLOW_STEPS_HARD_MAX is the absolute
// ceiling.
const steps = Joi.array()
    .items(Joi.object({
        workId: Joi.string()
            .trim()
            .pattern(ENCODED_ID_PATTERN)
            .required()
            .label('Step work')
            .messages({
                'string.base': 'Pick the work for this step.',
                'string.empty': 'Pick the work for this step.',
                'string.pattern.base': 'The work picked for this step is invalid. Pick it again.',
                'any.required': 'Pick the work for this step.'
            })
    }).messages({ 'object.base': 'Each step must have a work.' }))
    .min(FLOW_STEPS_MIN)
    .max(FLOW_STEPS_HARD_MAX)
    .unique('workId')
    .required()
    .label('Steps')
    .messages({
        'array.base': '{{#label}} must be a list.',
        'array.min': `Add at least ${FLOW_STEPS_MIN} step.`,
        'array.max': `A flow can have at most ${FLOW_STEPS_HARD_MAX} steps.`,
        'array.unique': 'This work is already a step in the flow.',
        'array.sparse': '{{#label}} cannot contain empty entries.',
        'any.required': `Add at least ${FLOW_STEPS_MIN} step.`
    });

const encodedId = Joi.string()
    .trim()
    .pattern(ENCODED_ID_PATTERN)
    .required()
    .label('Flow id')
    .messages({
        'string.base': '{{#label}} is invalid.',
        'string.empty': '{{#label}} is required.',
        'string.pattern.base': '{{#label}} is invalid.',
        'any.required': '{{#label}} is required.'
    });

// POST /create-flow  { name, code, description?, precedence?, isDefault?, steps: [{ workId }] }
// (no precedence / past the end = last)
export const createFlowSchema = Joi.object({
    name,
    code,
    description,
    precedence: precedenceField('Precedence'),
    isDefault,
    steps
});

// PUT /update-flow/:id  - the whole flow is sent: a missing description =
// cleared, steps replaced as sent; no precedence = keep its place;
// isDefault true = make it the default (false never un-defaults it - mark
// another flow as default instead).
export const updateFlowSchema = Joi.object({
    name,
    code,
    description,
    precedence: precedenceField('Precedence'),
    isDefault,
    steps
});

// /:id routes
export const flowIdParamSchema = Joi.object({
    id: encodedId
});

// GET /get-flows
export const listFlowsQuerySchema = Joi.object({
    page: Joi.number().integer().min(1).max(100000).default(1).label('Page')
        .messages({ 'number.base': '{{#label}} must be a number.' }),
    limit: Joi.number().integer().min(1).max(FLOW_PAGE_SIZE_MAX).default(FLOW_PAGE_SIZE_DEFAULT).label('Page size')
        .messages({ 'number.base': '{{#label}} must be a number.' }),
    // Case-insensitive "contains" search on the flow name, code AND step names.
    search: Joi.string()
        .max(RAW_INPUT_MAX_LENGTH)
        .allow('')
        .custom((value, helpers) => {
            const clean = sanitizeText(value);
            if (clean.length > FLOW_NAME_MAX_LENGTH) return helpers.error('string.max', { limit: FLOW_NAME_MAX_LENGTH });
            return clean;
        })
        .default('')
        .label('Search')
        .messages({ 'string.max': `{{#label}} must be at most ${FLOW_NAME_MAX_LENGTH} characters long.` }),
    status: Joi.string().valid(...FLOW_STATUS_FILTERS).default('all').label('Status')
        .messages({ 'any.only': '{{#label}} must be one of: all, A (active), I (inactive).' }),
    sortBy: Joi.string().valid(...FLOW_SORT_OPTIONS).default('precedence').label('Sort')
        .messages({ 'any.only': `{{#label}} must be one of: ${FLOW_SORT_OPTIONS.join(', ')}.` }),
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
