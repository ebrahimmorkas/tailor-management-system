import Joi from 'joi';

// Shared Joi pieces for any list with a vendor-chosen order
// (services/common/precedenceService.js).

// Highest position anyone could ever mean - a larger number is refused, any
// number past the end of the list is simply placed last by the service.
export const PRECEDENCE_MAX = 100000;
export const MOVE_DIRECTIONS = ['up', 'down'];

/**
 * Optional position in the list (1 = first). Empty / missing = leave it to
 * the server (create: last; update: unchanged).
 */
export const precedenceField = (label = 'Precedence') => Joi.number()
    .integer()
    .min(1)
    .max(PRECEDENCE_MAX)
    .empty(['', null])
    .label(label)
    .messages({
        'number.base': '{{#label}} must be a whole number.',
        'number.integer': '{{#label}} must be a whole number.',
        'number.min': '{{#label}} must be 1 or more.',
        'number.max': `{{#label}} must be at most ${PRECEDENCE_MAX}.`,
        'number.unsafe': `{{#label}} must be at most ${PRECEDENCE_MAX}.`
    });

// PATCH /move-x/:id  { direction: 'up' | 'down' }
export const moveBodySchema = Joi.object({
    direction: Joi.string()
        .valid(...MOVE_DIRECTIONS)
        .required()
        .label('Direction')
        .messages({
            'any.only': '{{#label}} must be up or down.',
            'any.required': '{{#label}} is required.',
            'string.base': '{{#label}} must be up or down.'
        })
});
