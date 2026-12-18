import Joi from 'joi';
import { encodedId } from './common/encodedIdValidations.js';
import { sanitizeText } from './measurementMasterValidations.js';
import { searchOrderCustomersQuerySchema, createOrderCustomerSchema } from './orderValidations.js';
import {
    PROFILE_NAME_MAX_LENGTH,
    PROFILE_DESCRIPTION_MAX_LENGTH,
    PROFILE_VALUE_MAX_LENGTH,
    PROFILE_MEASUREMENTS_MAX,
    PROFILE_SUB_TYPES_MAX,
    DEFAULT_PROFILE_NAME
} from '../../models/CustomerMeasurement.js';

// What the screens need to check a profile the same way.
export const PROFILE_LIMITS = Object.freeze({
    nameMaxLength: PROFILE_NAME_MAX_LENGTH,
    descriptionMaxLength: PROFILE_DESCRIPTION_MAX_LENGTH,
    valueMaxLength: PROFILE_VALUE_MAX_LENGTH,
    measurementsMax: PROFILE_MEASUREMENTS_MAX,
    subTypesMax: PROFILE_SUB_TYPES_MAX,
    defaultName: DEFAULT_PROFILE_NAME
});

// Letters, digits, spaces and . ( ) - / ' & - "Self", "Son (Ali)", "Size 2".
const NAME_PATTERN = /^[\p{L}\p{N} .()'&/-]+$/u;

const measurementValue = Joi.object({
    measurementId: encodedId('Measurement').required(),
    value: Joi.string()
        .max(PROFILE_VALUE_MAX_LENGTH * 2)
        .allow('', null)
        .custom((value) => sanitizeText(value || ''))
        .default('')
        .label('Measurement value')
        .custom((value, helpers) => (value.length > PROFILE_VALUE_MAX_LENGTH ? helpers.error('string.max', { limit: PROFILE_VALUE_MAX_LENGTH }) : value))
        .messages({
            'string.base': '{{#label}} must be text.',
            'string.max': `{{#label}} must be at most ${PROFILE_VALUE_MAX_LENGTH} characters long.`
        })
});

const measurements = Joi.array()
    .items(measurementValue)
    .max(PROFILE_MEASUREMENTS_MAX)
    .unique('measurementId')
    .default([])
    .label('Measurements')
    .messages({
        'array.base': '{{#label}} must be a list.',
        'array.max': `At most ${PROFILE_MEASUREMENTS_MAX} measurements.`,
        'array.unique': 'The same measurement is entered twice.'
    });

const subTypeIds = Joi.array()
    .items(encodedId('Sub type'))
    .max(PROFILE_SUB_TYPES_MAX)
    .unique()
    .default([])
    .label('Sub types')
    .messages({
        'array.base': '{{#label}} must be a list.',
        'array.max': `At most ${PROFILE_SUB_TYPES_MAX} sub types.`,
        'array.unique': 'The same sub type is picked twice.'
    });

const name = Joi.string()
    .trim()
    .max(PROFILE_NAME_MAX_LENGTH)
    .pattern(NAME_PATTERN)
    .allow('', null)
    .empty(['', null])
    .default(null)
    .label('Name')
    .messages({
        'string.base': '{{#label}} must be text.',
        'string.max': `{{#label}} must be at most ${PROFILE_NAME_MAX_LENGTH} characters long.`,
        'string.pattern.base': "{{#label}} can only have letters, numbers, spaces and . ( ) - / ' &"
    });

const description = Joi.string()
    .max(PROFILE_DESCRIPTION_MAX_LENGTH * 2)
    .allow('', null)
    .custom((value) => sanitizeText(value || ''))
    .custom((value, helpers) => (value.length > PROFILE_DESCRIPTION_MAX_LENGTH ? helpers.error('string.max', { limit: PROFILE_DESCRIPTION_MAX_LENGTH }) : value))
    .empty(['', null])
    .default(null)
    .label('Description')
    .messages({
        'string.base': '{{#label}} must be text.',
        'string.max': `{{#label}} must be at most ${PROFILE_DESCRIPTION_MAX_LENGTH} characters long.`
    });

// POST /create-profile
export const createProfileSchema = Joi.object({
    customerId: encodedId('Customer').required(),
    clothTypeId: encodedId('Cloth').required(),
    subTypeIds,
    name,
    measurements,
    description
});

// PUT /update-profile/:id - the cloth and customer never change.
export const updateProfileSchema = Joi.object({
    subTypeIds,
    name,
    measurements,
    description
});

export const profileIdParamSchema = Joi.object({ id: encodedId('Saved measurement').required() });
export const customerIdParamSchema = Joi.object({ customerId: encodedId('Customer').required() });

// GET /orders/get-customer-prefetch/:customerId - editing: leave the order itself out.
export const prefetchQuerySchema = Joi.object({
    excludeOrderId: encodedId('Order').allow('', null).empty(['', null]).default(null)
});

// The page's customer search / add: the same rules as the order screen's.
export const searchProfileCustomersQuerySchema = searchOrderCustomersQuerySchema;
export const createProfileCustomerSchema = createOrderCustomerSchema;
