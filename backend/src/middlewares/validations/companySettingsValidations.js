import Joi from 'joi';
import { sanitizeText } from './measurementMasterValidations.js';
import {
    DISPLAY_NAME_MAX_LENGTH,
    MODULE_DISPLAY_NAMES,
    BILL_NUMBER_FORMATS,
    BILL_NUMBER_GENERATION_MODES,
    BILL_NUMBER_LENGTH_LOWER_BOUND,
    BILL_NUMBER_LENGTH_UPPER_BOUND,
    BILL_PREFIX_MAX_LENGTH
} from '../../models/CompanySettings.js';
import { ROLL_SIZES_HARD_MAX } from '../../models/common/rollSize.js';
import { rollSizeNumber } from './common/rollSizeValidations.js';

const lengthField = (label) => Joi.number()
    .integer()
    .min(BILL_NUMBER_LENGTH_LOWER_BOUND)
    .max(BILL_NUMBER_LENGTH_UPPER_BOUND)
    .required()
    .label(label)
    .messages({
        'number.base': '{{#label}} must be a number.',
        'number.integer': '{{#label}} must be a whole number.',
        'number.min': `{{#label}} must be at least ${BILL_NUMBER_LENGTH_LOWER_BOUND}.`,
        'number.max': `{{#label}} must be at most ${BILL_NUMBER_LENGTH_UPPER_BOUND}.`,
        'any.required': '{{#label}} is required.'
    });

// The settings of a numbered record (bill number, order number) - every
// field, every time.
// Prefix and special characters belong to the alphanumeric format only: for
// numeric they must be empty / false (the form clears them on switching).
const numberSettingsSchema = (noun) => Joi.object({
    format: Joi.string().valid(...BILL_NUMBER_FORMATS).required().label(`${noun} type`)
        .messages({
            'any.only': '{{#label}} must be numeric or alphanumeric.',
            'any.required': '{{#label}} is required.',
            'string.base': '{{#label}} must be numeric or alphanumeric.'
        }),
    generationMode: Joi.string().valid(...BILL_NUMBER_GENERATION_MODES).required().label(`${noun} entry`)
        .messages({
            'any.only': '{{#label}} must be auto or manual.',
            'any.required': '{{#label}} is required.',
            'string.base': '{{#label}} must be auto or manual.'
        }),
    minLength: lengthField('Minimum length'),
    maxLength: lengthField('Maximum length').min(Joi.ref('minLength'))
        .messages({ 'number.min': '{{#label}} cannot be less than the minimum length.' }),
    prefix: Joi.string()
        .trim()
        .uppercase()
        .allow('')
        .default('')
        .max(BILL_PREFIX_MAX_LENGTH)
        .pattern(/^[A-Z0-9]*$/)
        .when('format', {
            is: 'numeric',
            then: Joi.valid('').messages({ 'any.only': `{{#label}} is only available for alphanumeric ${noun.toLowerCase()}s.` })
        })
        .custom((value, helpers) => {
            // At least one digit must still fit after the prefix.
            const { maxLength } = helpers.state.ancestors[0];
            if (value && typeof maxLength === 'number' && value.length >= maxLength) {
                return helpers.error('prefix.tooLong', { maxLength });
            }
            return value;
        })
        .label('Prefix')
        .messages({
            'string.base': '{{#label}} must be text.',
            'string.max': `{{#label}} must be at most ${BILL_PREFIX_MAX_LENGTH} characters long.`,
            'string.pattern.base': '{{#label}} may contain only letters and digits.',
            'prefix.tooLong': '{{#label}} must be shorter than the maximum length ({{#maxLength}}) so there is room for the number.'
        }),
    allowSpecialCharacters: Joi.boolean()
        .default(false)
        .when('format', {
            is: 'numeric',
            then: Joi.valid(false).messages({ 'any.only': `{{#label}} is only available for alphanumeric ${noun.toLowerCase()}s.` })
        })
        .label('Allow - and /')
        .messages({ 'boolean.base': '{{#label}} must be true or false.' })
});

// PUT /update-bill-number-settings
export const billNumberSettingsSchema = numberSettingsSchema('Bill number');

// PUT /update-order-number-settings
export const orderNumberSettingsSchema = numberSettingsSchema('Order number');

// Hard cap on what is even looked at, before sanitizing.
const DISPLAY_NAME_RAW_MAX_LENGTH = 300;

// One module display name: required when sent (clearing it is refused - the
// form shows the error), any characters but never markup or invisible
// characters, 1-50 long after cleaning.
// Joi.any + custom so a cleared value (null, '', only spaces) gives exactly
// one "is required" message, whatever form it arrives in.
const displayName = (label) => Joi.any()
    .custom((value, helpers) => {
        if (value === null) return helpers.error('displayName.empty');
        if (typeof value !== 'string') return helpers.error('string.base');
        if (value.length > DISPLAY_NAME_RAW_MAX_LENGTH) return helpers.error('displayName.max');
        const clean = sanitizeText(value);
        if (clean.length === 0) return helpers.error('displayName.empty');
        if (clean.length > DISPLAY_NAME_MAX_LENGTH) return helpers.error('displayName.max');
        return clean;
    })
    .label(label)
    .messages({
        'string.base': '{{#label}} must be text.',
        'displayName.empty': '{{#label}} is required.',
        'displayName.max': `{{#label}} must be at most ${DISPLAY_NAME_MAX_LENGTH} characters long.`
    });

// PUT /update-module-display-names - { embroideryDisplayName?, makkhiDisplayName? }.
// Only the names of modules the vendor has on are shown in the form; the
// service refuses any other one. At least one name must be sent; null is
// treated as cleared (refused).
export const moduleDisplayNamesSchema = Joi.object(
    Object.fromEntries(MODULE_DISPLAY_NAMES.map(({ field, label }) => [field, displayName(label)]))
)
    .or(...MODULE_DISPLAY_NAMES.map(({ field }) => field))
    .messages({
        'object.missing': 'Send at least one display name.',
        'object.base': 'Display names must be an object.'
    });

// PUT /update-fabric-roll-sizes - { rollSizes: [30, 45, 55.5] }: the WHOLE
// list every time (a size left out is removed; [] = none). Duplicates are
// refused (30 and 30.00 are the same size); stored smallest first.
export const fabricRollSizesSchema = Joi.object({
    rollSizes: Joi.array()
        .items(rollSizeNumber('Roll size'))
        .max(ROLL_SIZES_HARD_MAX)
        .unique()
        .required()
        .label('Roll sizes')
        .messages({
            'array.base': '{{#label}} must be a list of numbers.',
            'array.max': `{{#label}} can have at most ${ROLL_SIZES_HARD_MAX} entries.`,
            'array.unique': 'Each roll size can be listed only once ({{#value}} m is repeated).',
            'array.sparse': '{{#label}} cannot have empty entries.',
            'any.required': '{{#label}} is required.'
        })
}).messages({ 'object.base': 'Roll sizes must be sent as an object.' });
