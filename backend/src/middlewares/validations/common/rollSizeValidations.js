import Joi from 'joi';
import { ROLL_SIZE_MIN, ROLL_SIZE_MAX, ROLL_SIZE_DECIMALS, roundRollSize } from '../../../models/common/rollSize.js';

// One fabric roll size in meters, as typed (JSON number or numeric text):
// ROLL_SIZE_MIN or more, at most ROLL_SIZE_DECIMALS decimals. Stored rounded
// so float noise (55.499999...) never reaches the database. Add .required()
// where a single value must be sent (not on array items: Joi would then
// demand at least one).

const SCALE = 10 ** ROLL_SIZE_DECIMALS;
const EPSILON = 1e-6;

export const rollSizeNumber = (label = 'Roll size') => Joi.number()
    .min(ROLL_SIZE_MIN)
    .max(ROLL_SIZE_MAX)
    .custom((value, helpers) => {
        const scaled = value * SCALE;
        if (Math.abs(scaled - Math.round(scaled)) > EPSILON) return helpers.error('rollSize.decimals');
        return roundRollSize(value);
    })
    .label(label)
    .messages({
        'number.base': '{{#label}} must be a number of meters (e.g. 30 or 27.5).',
        'number.infinity': '{{#label}} must be a number of meters (e.g. 30 or 27.5).',
        'number.unsafe': `{{#label}} must be at most ${ROLL_SIZE_MAX} meters.`,
        'number.min': `{{#label}} must be at least ${ROLL_SIZE_MIN} meter.`,
        'number.max': `{{#label}} must be at most ${ROLL_SIZE_MAX} meters.`,
        'rollSize.decimals': `{{#label}} can have at most ${ROLL_SIZE_DECIMALS} decimals.`,
        'any.required': '{{#label}} is required.'
    });
