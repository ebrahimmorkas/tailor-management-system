import Joi from 'joi';
import {
    BILL_NUMBER_FORMATS,
    BILL_NUMBER_GENERATION_MODES,
    BILL_NUMBER_LENGTH_LOWER_BOUND,
    BILL_NUMBER_LENGTH_UPPER_BOUND,
    BILL_PREFIX_MAX_LENGTH
} from '../../models/CompanySettings.js';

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

// PUT /update-bill-number-settings - every field, every time.
// Prefix and special characters belong to the alphanumeric format only: for
// numeric they must be empty / false (the form clears them on switching).
export const billNumberSettingsSchema = Joi.object({
    format: Joi.string().valid(...BILL_NUMBER_FORMATS).required().label('Bill number type')
        .messages({
            'any.only': '{{#label}} must be numeric or alphanumeric.',
            'any.required': '{{#label}} is required.',
            'string.base': '{{#label}} must be numeric or alphanumeric.'
        }),
    generationMode: Joi.string().valid(...BILL_NUMBER_GENERATION_MODES).required().label('Bill number entry')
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
            then: Joi.valid('').messages({ 'any.only': '{{#label}} is only available for alphanumeric bill numbers.' })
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
            then: Joi.valid(false).messages({ 'any.only': '{{#label}} is only available for alphanumeric bill numbers.' })
        })
        .label('Allow - and /')
        .messages({ 'boolean.base': '{{#label}} must be true or false.' })
});
