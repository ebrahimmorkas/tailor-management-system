import Joi from 'joi';

// Shared rules for every account - a customer who signs up and one the admin
// adds must end up with identically valid accounts.
export const PHONE_PATTERN = /^\+?[0-9]{10,14}$/;
const PHONE_LENGTH_MESSAGE = '{{#label}} must be 10 to 14 digits long.';
const PHONE_PATTERN_MESSAGE = '{{#label}} must be 10 to 14 digits, with an optional leading +.';
export const USERNAME_PATTERN = /^[a-z0-9._]+$/;
const USERNAME_PATTERN_MESSAGE = '{{#label}} may only contain lowercase letters, numbers, dots and underscores.';
export const PASSWORD_PATTERN = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).+$/;
const PASSWORD_PATTERN_MESSAGE = '{{#label}} must contain at least one uppercase letter, one lowercase letter and one number.';

// Self-registration (POST /api/auth/register). Mirrors User.js (name 2-50,
// phone 10-14, lowercase email/username) so a bad value is answered with a
// 400 and a readable message instead of reaching Mongoose as a 500.
export const registerSchema = Joi.object({
    name: Joi.string().trim().min(2).max(50).required().label('Name'),
    username: Joi.string().trim().lowercase().min(3).max(30)
        .pattern(USERNAME_PATTERN)
        .required()
        .label('Username')
        .messages({ 'string.pattern.base': USERNAME_PATTERN_MESSAGE }),
    email: Joi.string().trim().lowercase().email().max(254).required().label('Email'),
    phone_no: Joi.string().trim().min(10).max(14)
        .pattern(PHONE_PATTERN)
        .required()
        .label('Phone number')
        .messages({
            'string.min': PHONE_LENGTH_MESSAGE,
            'string.max': PHONE_LENGTH_MESSAGE,
            'string.pattern.base': PHONE_PATTERN_MESSAGE
        }),
    // Optional: an empty value is treated as "not given".
    whatsapp_no: Joi.string().trim().min(10).max(14)
        .pattern(PHONE_PATTERN)
        .empty(['', null])
        .label('WhatsApp number')
        .messages({
            'string.min': PHONE_LENGTH_MESSAGE,
            'string.max': PHONE_LENGTH_MESSAGE,
            'string.pattern.base': PHONE_PATTERN_MESSAGE
        }),
    password: Joi.string().min(8).max(128)
        .pattern(PASSWORD_PATTERN)
        .required()
        .label('Password')
        .messages({ 'string.pattern.base': PASSWORD_PATTERN_MESSAGE })
});

// POST /api/auth/login - identifier = username, email or phone number.
export const loginSchema = Joi.object({
    identifier: Joi.string().trim().lowercase().max(254).required().label('Username, email or phone'),
    password: Joi.string().max(128).required().label('Password')
});
