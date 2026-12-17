import Joi from 'joi';

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const EARLIEST_DAY = '2000-01-01';
const LATEST_DAY = '2100-12-31';

// A calendar day 'YYYY-MM-DD' that really exists (no 31 Feb), between
// EARLIEST_DAY and LATEST_DAY.
export const day = (label) => Joi.string()
    .trim()
    .pattern(DAY_PATTERN)
    .custom((value, helpers) => {
        const [y, m, d] = value.split('-').map(Number);
        const date = new Date(Date.UTC(y, m - 1, d));
        if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return helpers.error('day.invalid');
        if (value < EARLIEST_DAY || value > LATEST_DAY) return helpers.error('day.range');
        return value;
    })
    .label(label)
    .messages({
        'string.base': '{{#label}} must be a date.',
        'string.empty': '{{#label}} is required.',
        'string.pattern.base': '{{#label}} must be a date (YYYY-MM-DD).',
        'day.invalid': '{{#label}} is not a real date.',
        'day.range': `{{#label}} must be between ${EARLIEST_DAY} and ${LATEST_DAY}.`,
        'any.required': '{{#label}} is required.'
    });

export const optionalDay = (label) => day(label).allow(null, '').empty(['', null]).default(null);
