import Joi from 'joi';

// Shared account rules - every account (owner or staff) must end up equally
// valid, so the Users module (usersValidations.js) uses these too.
export const PHONE_PATTERN = /^\+?[0-9]{10,14}$/;
export const PHONE_LENGTH_MESSAGE = '{{#label}} must be 10 to 14 digits long.';
export const PHONE_PATTERN_MESSAGE = '{{#label}} must be 10 to 14 digits, with an optional leading +.';
export const PASSWORD_PATTERN = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).+$/;
export const PASSWORD_PATTERN_MESSAGE = '{{#label}} must contain at least one uppercase letter, one lowercase letter and one number.';
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

// POST /api/auth/login - identifier = the account's email or phone number
// (the same rules for the owner and staff users).
export const loginSchema = Joi.object({
    identifier: Joi.string().trim().lowercase().max(254).required().label('Email or phone number')
        .messages({
            'string.base': '{{#label}} must be text.',
            'string.empty': '{{#label}} is required.',
            'any.required': '{{#label}} is required.'
        }),
    password: Joi.string().max(PASSWORD_MAX_LENGTH).required().label('Password')
        .messages({
            'string.base': '{{#label}} must be text.',
            'string.empty': '{{#label}} is required.',
            'any.required': '{{#label}} is required.'
        })
});
