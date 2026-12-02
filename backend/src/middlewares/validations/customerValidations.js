import Joi from 'joi';
import {
    CUSTOMER_NAME_MAX_LENGTH,
    CUSTOMER_EMAIL_MAX_LENGTH,
    CUSTOMER_ADDRESS_MAX_LENGTH,
    CUSTOMER_PHONE_LENGTH,
    CUSTOMER_ITS_LENGTH,
    CUSTOMER_NAME_PATTERN,
    INDIAN_MOBILE_PATTERN,
    ITS_NUMBER_PATTERN
} from '../../models/Customer.js';
import { BILL_NUMBER_LENGTH_UPPER_BOUND } from '../../models/CompanySettings.js';
import { sanitizeText } from './measurementMasterValidations.js';

export const CUSTOMER_SORT_OPTIONS = ['newest', 'oldest', 'nameAsc', 'nameDesc', 'recentlyUpdated'];
export const CUSTOMER_STATUS_FILTERS = ['all', 'A', 'I'];
export const CUSTOMER_SEARCH_MODES = ['startsWith', 'contains'];
export const CUSTOMER_PAGE_SIZE_DEFAULT = 10;
export const CUSTOMER_PAGE_SIZE_MAX = 100;

// Hard cap on what is even looked at, before sanitizing (a 1 MB string must
// not reach the regexes below).
const RAW_TEXT_MAX_LENGTH = 300;
const RAW_ADDRESS_MAX_LENGTH = 2000;
const SEARCH_MAX_LENGTH = CUSTOMER_EMAIL_MAX_LENGTH;

// Address keeps line breaks, so it gets its own sanitizer: control and
// invisible characters, tags and < > removed; spaces collapsed per line; at
// most one blank line in a row.
// eslint-disable-next-line no-control-regex
const ADDRESS_INVISIBLE_CHARS = /[\u0000-\u0009\u000B-\u001F\u007F-\u009F­​-‏‪-‮⁠-⁤⁦-⁩﻿]/g;
const HTML_TAGS = /<[^>]*>/g;
const ANGLE_BRACKETS = /[<>]/g;
const sanitizeAddress = (value) => value
    .normalize('NFKC')
    .replace(/\r\n?/g, '\n')
    .replace(ADDRESS_INVISIBLE_CHARS, '')
    .replace(HTML_TAGS, '')
    .replace(ANGLE_BRACKETS, '')
    .split('\n')
    .map((line) => line.replace(/[^\S\n]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

const COMMON_MESSAGES = {
    'string.base': '{{#label}} must be text.',
    'string.max': '{{#label}} is too long.'
};

// Optional text field: '' / null / missing all mean "not given" -> null.
const optionalString = (label, rawMax) => Joi.string()
    .max(rawMax)
    .allow(null)
    .empty('')
    .default(null)
    .label(label);

const name = optionalString('Name', RAW_TEXT_MAX_LENGTH)
    .custom((value, helpers) => {
        if (value === null) return null;
        const clean = sanitizeText(value);
        if (!clean) return null;
        if (clean.length > CUSTOMER_NAME_MAX_LENGTH) return helpers.error('customer.nameMax');
        if (!CUSTOMER_NAME_PATTERN.test(clean)) return helpers.error('customer.namePattern');
        return clean;
    })
    .messages({
        ...COMMON_MESSAGES,
        'customer.nameMax': `{{#label}} must be at most ${CUSTOMER_NAME_MAX_LENGTH} characters long.`,
        'customer.namePattern': '{{#label}} may contain only English letters, spaces and dots (e.g. M. Hussain).'
    });

const mobileNumber = (label) => Joi.string()
    .trim()
    .allow(null)
    .empty('')
    .default(null)
    .max(CUSTOMER_PHONE_LENGTH)
    .pattern(INDIAN_MOBILE_PATTERN)
    .label(label)
    .messages({
        ...COMMON_MESSAGES,
        'string.max': `{{#label}} must be exactly ${CUSTOMER_PHONE_LENGTH} digits.`,
        'string.pattern.base': `{{#label}} must be exactly ${CUSTOMER_PHONE_LENGTH} digits (numbers only) and start with 6, 7, 8 or 9.`
    });

const email = Joi.string()
    .trim()
    .lowercase()
    .allow(null)
    .empty('')
    .default(null)
    .max(CUSTOMER_EMAIL_MAX_LENGTH)
    .email({ tlds: { allow: false }, minDomainSegments: 2 })
    .label('Email')
    .messages({
        ...COMMON_MESSAGES,
        'string.max': `{{#label}} must be at most ${CUSTOMER_EMAIL_MAX_LENGTH} characters long.`,
        'string.email': '{{#label}} must be a valid email address.'
    });

const itsNumber = Joi.string()
    .trim()
    .allow(null)
    .empty('')
    .default(null)
    .max(CUSTOMER_ITS_LENGTH)
    .pattern(ITS_NUMBER_PATTERN)
    .label('ITS number')
    .messages({
        ...COMMON_MESSAGES,
        'string.max': `{{#label}} must be exactly ${CUSTOMER_ITS_LENGTH} digits.`,
        'string.pattern.base': `{{#label}} must be exactly ${CUSTOMER_ITS_LENGTH} digits (numbers only) and cannot start with 0.`
    });

const address = optionalString('Address', RAW_ADDRESS_MAX_LENGTH)
    .custom((value, helpers) => {
        if (value === null) return null;
        const clean = sanitizeAddress(value);
        if (!clean) return null;
        if (clean.length > CUSTOMER_ADDRESS_MAX_LENGTH) return helpers.error('customer.addressMax');
        return clean;
    })
    .messages({
        ...COMMON_MESSAGES,
        'customer.addressMax': `{{#label}} must be at most ${CUSTOMER_ADDRESS_MAX_LENGTH} characters long.`
    });

// Only the shape is checked here; the vendor's own rules (numeric /
// alphanumeric, min/max length, - and /) are applied by the service, which
// has their Company Settings. Missing = auto-generate (create) / keep (update).
const billNumber = Joi.string()
    .trim()
    .uppercase()
    .empty('')
    .max(BILL_NUMBER_LENGTH_UPPER_BOUND)
    .pattern(/^[A-Z0-9/-]+$/)
    .label('Bill number')
    .messages({
        ...COMMON_MESSAGES,
        'string.max': `{{#label}} must be at most ${BILL_NUMBER_LENGTH_UPPER_BOUND} characters long.`,
        'string.pattern.base': '{{#label}} may contain only letters, digits, - and /.'
    });

const isWhatsappSameAsPhone = Joi.boolean().default(false).label('WhatsApp same as phone')
    .messages({ 'boolean.base': '{{#label}} must be true or false.' });

// Create and update take the whole form. When the "same as phone" box is
// ticked a phone number is required, a different WhatsApp number is refused,
// and the phone number is copied into whatsappNumber.
const customerBody = Joi.object({
    name,
    phoneNumber: mobileNumber('Phone number').when('isWhatsappSameAsPhone', {
        is: true,
        then: Joi.required().invalid(null).messages({
            'any.required': 'Phone number is required when the WhatsApp number is the same as the phone number.',
            'any.invalid': 'Phone number is required when the WhatsApp number is the same as the phone number.'
        })
    }),
    whatsappNumber: mobileNumber('WhatsApp number').when('isWhatsappSameAsPhone', {
        is: true,
        then: Joi.valid(null, Joi.ref('phoneNumber')).messages({ 'any.only': 'WhatsApp number must be the same as the phone number when that box is ticked.' })
    }),
    isWhatsappSameAsPhone,
    email,
    itsNumber,
    address,
    billNumber
}).custom((value) => {
    if (value.isWhatsappSameAsPhone) value.whatsappNumber = value.phoneNumber;
    return value;
});

// POST /create-customer
export const createCustomerSchema = customerBody;

// PUT /update-customer/:id
export const updateCustomerSchema = customerBody;

// Ids travel encoded (common.encodeId - base64url). The controller decodes
// them; this only rejects anything that cannot possibly be one.
export const customerIdParamSchema = Joi.object({
    id: Joi.string()
        .trim()
        .pattern(/^[A-Za-z0-9_-]{16,128}$/)
        .required()
        .label('Customer id')
        .messages({
            'string.base': '{{#label}} is invalid.',
            'string.empty': '{{#label}} is required.',
            'string.pattern.base': '{{#label}} is invalid.',
            'any.required': '{{#label}} is required.'
        })
});

// GET /get-customers
export const listCustomersQuerySchema = Joi.object({
    page: Joi.number().integer().min(1).max(100000).default(1).label('Page')
        .messages({ 'number.base': '{{#label}} must be a number.' }),
    limit: Joi.number().integer().min(1).max(CUSTOMER_PAGE_SIZE_MAX).default(CUSTOMER_PAGE_SIZE_DEFAULT).label('Page size')
        .messages({ 'number.base': '{{#label}} must be a number.' }),
    // Matched against name, phone, WhatsApp, email, ITS (when shown) and bill number.
    search: Joi.string()
        .max(RAW_TEXT_MAX_LENGTH)
        .allow('')
        .custom((value, helpers) => {
            const clean = sanitizeText(value);
            if (clean.length > SEARCH_MAX_LENGTH) return helpers.error('string.max', { limit: SEARCH_MAX_LENGTH });
            return clean;
        })
        .default('')
        .label('Search')
        .messages({ 'string.max': `{{#label}} must be at most ${SEARCH_MAX_LENGTH} characters long.` }),
    searchMode: Joi.string().valid(...CUSTOMER_SEARCH_MODES).default('startsWith').label('Search mode')
        .messages({ 'any.only': '{{#label}} must be startsWith or contains.' }),
    status: Joi.string().valid(...CUSTOMER_STATUS_FILTERS).default('all').label('Status')
        .messages({ 'any.only': '{{#label}} must be one of: all, A (active), I (inactive).' }),
    sortBy: Joi.string().valid(...CUSTOMER_SORT_OPTIONS).default('newest').label('Sort')
        .messages({ 'any.only': `{{#label}} must be one of: ${CUSTOMER_SORT_OPTIONS.join(', ')}.` }),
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
