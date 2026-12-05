import Joi from 'joi';
import { sanitizeText } from './measurementMasterValidations.js';
import {
    PHONE_PATTERN,
    PHONE_LENGTH_MESSAGE,
    PHONE_PATTERN_MESSAGE,
    PASSWORD_PATTERN,
    PASSWORD_PATTERN_MESSAGE,
    PASSWORD_MIN_LENGTH,
    PASSWORD_MAX_LENGTH
} from './authValidations.js';
import { MODULE_PERMISSIONS } from '../../models/ModuleMaster.js';
import {
    USER_NAME_MIN_LENGTH,
    USER_NAME_MAX_LENGTH,
    USER_ROLES_MAX,
    USER_EXTRA_MODULES_MAX,
    USER_DESIGNATIONS_MAX
} from '../../models/User.js';
import { CUSTOMER_NAME_PATTERN } from '../../models/Customer.js';

export const USER_SORT_OPTIONS = ['newest', 'oldest', 'nameAsc', 'nameDesc', 'recentlyUpdated', 'lastLogin'];
export const USER_STATUS_FILTERS = ['all', 'A', 'I'];
export const USER_PAGE_SIZE_DEFAULT = 10;
export const USER_PAGE_SIZE_MAX = 100;
export const USER_BULK_MAX = 100;
const EMAIL_MAX_LENGTH = 254;
const SEARCH_MAX_LENGTH = 100;

// Hard cap on what is even looked at, before sanitizing.
const RAW_INPUT_MAX_LENGTH = 300;
// ModuleMaster.code format.
const MODULE_CODE_PATTERN = /^[A-Z0-9_]{1,50}$/;
// A calendar day, "YYYY-MM-DD".
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MAX_YEAR = 2100;

// Built once at load time and reused by every request.

// Same rule as a customer's name: English letters, spaces and dots
// ("M. Hussain"), never markup or invisible characters.
const name = Joi.string()
    .max(RAW_INPUT_MAX_LENGTH)
    .custom((value, helpers) => {
        const clean = sanitizeText(value);
        if (clean.length === 0) return helpers.error('name.empty');
        if (clean.length < USER_NAME_MIN_LENGTH) return helpers.error('name.min');
        if (clean.length > USER_NAME_MAX_LENGTH) return helpers.error('name.max');
        if (!CUSTOMER_NAME_PATTERN.test(clean)) return helpers.error('name.pattern');
        return clean;
    })
    .required()
    .label('Name')
    .messages({
        'string.base': '{{#label}} must be text.',
        'string.empty': '{{#label}} is required.',
        'string.max': `{{#label}} must be at most ${USER_NAME_MAX_LENGTH} characters long.`,
        'any.required': '{{#label}} is required.',
        'name.empty': '{{#label}} is required.',
        'name.min': `{{#label}} must be at least ${USER_NAME_MIN_LENGTH} characters long.`,
        'name.max': `{{#label}} must be at most ${USER_NAME_MAX_LENGTH} characters long.`,
        'name.pattern': '{{#label}} may contain only English letters, spaces and dots (e.g. M. Hussain).'
    });

// Sign-in identifier - stored lower-cased (login lower-cases what is typed).
const email = Joi.string()
    .trim()
    .lowercase()
    .max(EMAIL_MAX_LENGTH)
    .email({ tlds: { allow: false }, minDomainSegments: 2 })
    .required()
    .label('Email')
    .messages({
        'string.base': '{{#label}} must be text.',
        'string.empty': '{{#label}} is required.',
        'string.max': `{{#label}} must be at most ${EMAIL_MAX_LENGTH} characters long.`,
        'string.email': '{{#label}} must be a valid email address.',
        'any.required': '{{#label}} is required.'
    });

// Sign-in identifier - same rule as models/User.js phone_no.
const phone = Joi.string()
    .trim()
    .min(10)
    .max(14)
    .pattern(PHONE_PATTERN)
    .required()
    .label('Phone number')
    .messages({
        'string.base': '{{#label}} must be text.',
        'string.empty': '{{#label}} is required.',
        'string.min': PHONE_LENGTH_MESSAGE,
        'string.max': PHONE_LENGTH_MESSAGE,
        'string.pattern.base': PHONE_PATTERN_MESSAGE,
        'any.required': '{{#label}} is required.'
    });

const PASSWORD_MESSAGES = {
    'string.base': '{{#label}} must be text.',
    'string.empty': '{{#label}} is required.',
    'string.min': `{{#label}} must be at least ${PASSWORD_MIN_LENGTH} characters long.`,
    'string.max': `{{#label}} must be at most ${PASSWORD_MAX_LENGTH} characters long.`,
    'string.pattern.base': PASSWORD_PATTERN_MESSAGE,
    'password.spaces': '{{#label}} cannot start or end with a space.',
    'any.required': '{{#label}} is required.'
};

// Never trimmed (a password is taken exactly as typed) - spaces at the ends
// are refused instead, since they are almost always a typing mistake.
const passwordRule = Joi.string()
    .min(PASSWORD_MIN_LENGTH)
    .max(PASSWORD_MAX_LENGTH)
    .pattern(PASSWORD_PATTERN)
    .custom((value, helpers) => (value !== value.trim() ? helpers.error('password.spaces') : value))
    .label('Password')
    .messages(PASSWORD_MESSAGES);

// "YYYY-MM-DD" (a real date) or empty / null = never expires. The service
// turns it into the end of that day and checks it is not in the past.
const expiryDate = Joi.string()
    .trim()
    .allow(null)
    .empty('')
    .default(null)
    .pattern(DAY_PATTERN)
    .custom((value, helpers) => {
        const [year, month, day] = value.split('-').map(Number);
        const date = new Date(Date.UTC(year, month - 1, day));
        const isRealDay = date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
        if (!isRealDay) return helpers.error('expiry.invalid');
        if (year > DAY_MAX_YEAR) return helpers.error('expiry.tooFar');
        return value;
    })
    .label('Expiry date')
    .messages({
        'string.base': '{{#label}} must be a date.',
        'string.pattern.base': '{{#label}} must be a date (YYYY-MM-DD).',
        'expiry.invalid': '{{#label}} is not a real date.',
        'expiry.tooFar': `{{#label}} cannot be after the year ${DAY_MAX_YEAR}.`
    });

// Ids travel encoded (common.encodeId - base64url). The controller decodes
// them; this only rejects anything that cannot possibly be one.
const encodedId = (label) => Joi.string()
    .trim()
    .pattern(/^[A-Za-z0-9_-]{16,128}$/)
    .required()
    .label(label)
    .messages({
        'string.base': '{{#label}} is invalid.',
        'string.empty': '{{#label}} is required.',
        'string.pattern.base': '{{#label}} is invalid.',
        'any.required': '{{#label}} is required.'
    });

const moduleCode = Joi.string()
    .trim()
    .uppercase()
    .pattern(MODULE_CODE_PATTERN)
    .required()
    .label('Module')
    .messages({
        'string.base': '{{#label}} is invalid.',
        'string.empty': '{{#label}} is required.',
        'string.pattern.base': '{{#label}} is invalid.',
        'any.required': '{{#label}} is required.'
    });

// Whether a module and each operation are available to this vendor is
// checked by the service.
const permissions = Joi.array()
    .items(
        Joi.string()
            .valid(...MODULE_PERMISSIONS)
            .label('Permission')
            .messages({
                'string.base': '{{#label}} is invalid.',
                'any.only': `{{#label}} must be one of: ${MODULE_PERMISSIONS.join(', ')}.`
            })
    )
    .min(1)
    .max(MODULE_PERMISSIONS.length)
    .unique()
    .required()
    .label('Permissions')
    .messages({
        'array.base': '{{#label}} must be a list.',
        'array.min': 'Select at least one permission for this module.',
        'array.max': `{{#label}} can have at most ${MODULE_PERMISSIONS.length} entries.`,
        'array.unique': '{{#label}} cannot contain the same permission twice.',
        'any.required': '{{#label}} are required.'
    });

// Roles given to the user, each with its own expiry. May be empty (a user
// with no access sees the No Access page).
const roles = Joi.array()
    .items(Joi.object({
        roleId: encodedId('Role'),
        expiryDate
    }))
    .max(USER_ROLES_MAX)
    .unique('roleId')
    .default([])
    .label('Roles')
    .messages({
        'array.base': '{{#label}} must be a list.',
        'array.max': `A user can have at most ${USER_ROLES_MAX} roles.`,
        'array.unique': 'The same role cannot be given twice.'
    });

// Permissions given directly (outside a role), per module, each module with
// its own expiry.
const extraModules = Joi.array()
    .items(Joi.object({
        moduleCode,
        permissions,
        expiryDate
    }))
    .max(USER_EXTRA_MODULES_MAX)
    .unique('moduleCode')
    .default([])
    .label('Extra modules')
    .messages({
        'array.base': '{{#label}} must be a list.',
        'array.max': `A user can have at most ${USER_EXTRA_MODULES_MAX} extra modules.`,
        'array.unique': 'The same module cannot be given twice.'
    });

// Permissions the user's roles give that this user must not have.
const revokedPermissions = Joi.array()
    .items(Joi.object({
        moduleCode,
        permissions
    }))
    .max(USER_EXTRA_MODULES_MAX)
    .unique('moduleCode')
    .default([])
    .label('Removed permissions')
    .messages({
        'array.base': '{{#label}} must be a list.',
        'array.max': `{{#label}} can cover at most ${USER_EXTRA_MODULES_MAX} modules.`,
        'array.unique': 'The same module cannot be listed twice.'
    });

// Designation Master designations (encoded ids) - any number of the
// vendor's designations, each once. Optional: missing = unchanged on update
// (none on create); [] = none. Only accepted while Designation Master is
// available to the vendor (checked by the service).
const designationIds = Joi.array()
    .items(encodedId('Designation'))
    .max(USER_DESIGNATIONS_MAX)
    .unique()
    .label('Designations')
    .messages({
        'array.base': '{{#label}} must be a list.',
        'array.max': `A user can have at most ${USER_DESIGNATIONS_MAX} designations.`,
        'array.unique': 'The same designation cannot be given twice.'
    });

// POST /create-user - always created active.
export const createUserSchema = Joi.object({
    name,
    email,
    phone_no: phone,
    password: passwordRule.required(),
    roles,
    extraModules,
    revokedPermissions,
    designationIds
});

// PUT /update-user/:id - the whole user is sent (missing access lists =
// cleared). password: only to set a new one (empty = keep the current one);
// allowed only while the vendor's "admin may change passwords" feature is on.
// Status has its own routes (activate / deactivate / delete).
export const updateUserSchema = Joi.object({
    name,
    email,
    phone_no: phone,
    password: passwordRule.allow(null).empty(''),
    roles,
    extraModules,
    revokedPermissions,
    designationIds
});

// /:id routes
export const userIdParamSchema = Joi.object({
    id: encodedId('User id')
});

// Bulk activate / deactivate / delete: { ids: [...] }
export const bulkUserIdsSchema = Joi.object({
    ids: Joi.array()
        .items(encodedId('User id'))
        .min(1)
        .max(USER_BULK_MAX)
        .unique()
        .required()
        .label('Users')
        .messages({
            'array.base': '{{#label}} must be a list.',
            'array.min': 'Select at least one user.',
            'array.max': `At most ${USER_BULK_MAX} users can be changed at once.`,
            'array.unique': 'The same user cannot be listed twice.',
            'any.required': 'Select at least one user.'
        })
});

// GET /get-users
export const listUsersQuerySchema = Joi.object({
    page: Joi.number().integer().min(1).max(100000).default(1).label('Page')
        .messages({ 'number.base': '{{#label}} must be a number.' }),
    limit: Joi.number().integer().min(1).max(USER_PAGE_SIZE_MAX).default(USER_PAGE_SIZE_DEFAULT).label('Page size')
        .messages({ 'number.base': '{{#label}} must be a number.' }),
    // Case-insensitive "contains" search on name, email and phone. Empty = no search.
    search: Joi.string()
        .max(RAW_INPUT_MAX_LENGTH)
        .allow('')
        .custom((value, helpers) => {
            const clean = sanitizeText(value);
            if (clean.length > SEARCH_MAX_LENGTH) return helpers.error('string.max', { limit: SEARCH_MAX_LENGTH });
            return clean;
        })
        .default('')
        .label('Search')
        .messages({ 'string.max': `{{#label}} must be at most ${SEARCH_MAX_LENGTH} characters long.` }),
    status: Joi.string().valid(...USER_STATUS_FILTERS).default('all').label('Status')
        .messages({ 'any.only': '{{#label}} must be one of: all, A (active), I (inactive).' }),
    // Only users who have this role (encoded id). Empty = any.
    roleId: Joi.string().trim().pattern(/^[A-Za-z0-9_-]{16,128}$/).allow('').default('').label('Role')
        .messages({ 'string.pattern.base': '{{#label}} is invalid.' }),
    // Only users who have this designation (encoded id). Empty = any.
    designationId: Joi.string().trim().pattern(/^[A-Za-z0-9_-]{16,128}$/).allow('').default('').label('Designation')
        .messages({ 'string.pattern.base': '{{#label}} is invalid.', 'string.base': '{{#label}} is invalid.' }),
    sortBy: Joi.string().valid(...USER_SORT_OPTIONS).default('newest').label('Sort')
        .messages({ 'any.only': `{{#label}} must be one of: ${USER_SORT_OPTIONS.join(', ')}.` }),
    // Created-date range, both inclusive. The frontend sends the start of the
    // "from" day and the end of the "to" day.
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
