import Joi from 'joi';
import { sanitizeText } from './measurementMasterValidations.js';
import { MODULE_PERMISSIONS } from '../../models/ModuleMaster.js';
import {
    ROLE_NAME_MIN_LENGTH,
    ROLE_NAME_MAX_LENGTH,
    ROLE_DESCRIPTION_MAX_LENGTH,
    ROLE_MODULES_MAX
} from '../../models/Role.js';

export const ROLE_SORT_OPTIONS = ['newest', 'oldest', 'nameAsc', 'nameDesc', 'recentlyUpdated'];
export const ROLE_STATUS_FILTERS = ['all', 'A', 'I'];
export const ROLE_PAGE_SIZE_DEFAULT = 10;
export const ROLE_PAGE_SIZE_MAX = 100;

// Hard cap on what is even looked at, before sanitizing.
const RAW_INPUT_MAX_LENGTH = 500;
// ModuleMaster.code format.
const MODULE_CODE_PATTERN = /^[A-Z0-9_]{1,50}$/;

// Built once at load time and reused by every request.

// Any characters, but never markup or invisible characters (sanitizeText),
// stored as cleaned.
const roleName = Joi.string()
    .max(RAW_INPUT_MAX_LENGTH)
    .custom((value, helpers) => {
        const clean = sanitizeText(value);
        if (clean.length === 0) return helpers.error('roleName.empty');
        if (clean.length < ROLE_NAME_MIN_LENGTH) return helpers.error('roleName.min');
        if (clean.length > ROLE_NAME_MAX_LENGTH) return helpers.error('roleName.max');
        return clean;
    })
    .required()
    .label('Role name')
    .messages({
        'string.base': '{{#label}} must be text.',
        'string.empty': '{{#label}} is required.',
        'string.max': `{{#label}} must be at most ${ROLE_NAME_MAX_LENGTH} characters long.`,
        'any.required': '{{#label}} is required.',
        'roleName.empty': '{{#label}} must contain at least one visible character.',
        'roleName.min': `{{#label}} must be at least ${ROLE_NAME_MIN_LENGTH} characters long.`,
        'roleName.max': `{{#label}} must be at most ${ROLE_NAME_MAX_LENGTH} characters long.`
    });

// Optional. Empty / only spaces = no description (null).
const description = Joi.string()
    .max(RAW_INPUT_MAX_LENGTH * 2)
    .allow('', null)
    .custom((value, helpers) => {
        const clean = sanitizeText(value);
        if (clean.length > ROLE_DESCRIPTION_MAX_LENGTH) return helpers.error('description.max');
        return clean || null;
    })
    .empty(['', null])
    .default(null)
    .label('Description')
    .messages({
        'string.base': '{{#label}} must be text.',
        'string.max': `{{#label}} must be at most ${ROLE_DESCRIPTION_MAX_LENGTH} characters long.`,
        'description.max': `{{#label}} must be at most ${ROLE_DESCRIPTION_MAX_LENGTH} characters long.`
    });

// One module of the role: its code and the operations allowed in it. 'view'
// is added by the service when any other operation is chosen; whether the
// module and each operation are available to this vendor is checked there too.
const roleModule = Joi.object({
    moduleCode: Joi.string()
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
        }),
    permissions: Joi.array()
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
        })
});

// May be empty: modules can be added to the role later.
const modules = Joi.array()
    .items(roleModule)
    .max(ROLE_MODULES_MAX)
    .unique('moduleCode')
    .default([])
    .label('Modules')
    .messages({
        'array.base': '{{#label}} must be a list.',
        'array.max': `A role can have at most ${ROLE_MODULES_MAX} modules.`,
        'array.unique': 'The same module cannot be added twice.'
    });

// Ids travel encoded (common.encodeId - base64url). The controller decodes
// them; this only rejects anything that cannot possibly be one.
const encodedId = Joi.string()
    .trim()
    .pattern(/^[A-Za-z0-9_-]{16,128}$/)
    .required()
    .label('Role id')
    .messages({
        'string.base': '{{#label}} is invalid.',
        'string.empty': '{{#label}} is required.',
        'string.pattern.base': '{{#label}} is invalid.',
        'any.required': '{{#label}} is required.'
    });

// POST /create-role  { roleName, description?, modules? }  - always created active.
export const createRoleSchema = Joi.object({
    roleName,
    description,
    modules
});

// PUT /update-role/:id  { roleName, description?, modules?, status }
// The whole role is sent (a missing description / modules = cleared).
// status: 'A' / 'I' - activating / deactivating is part of editing. Deleting
// is not ('D' refused - use DELETE /delete-role/:id).
export const updateRoleSchema = Joi.object({
    roleName,
    description,
    modules,
    status: Joi.string()
        .valid('A', 'I')
        .required()
        .label('Status')
        .messages({
            'string.base': '{{#label}} is invalid.',
            'any.only': '{{#label}} must be A (active) or I (inactive).',
            'any.required': '{{#label}} is required.'
        })
});

// /:id routes
export const roleIdParamSchema = Joi.object({
    id: encodedId
});

// GET /get-roles
export const listRolesQuerySchema = Joi.object({
    page: Joi.number().integer().min(1).max(100000).default(1).label('Page')
        .messages({ 'number.base': '{{#label}} must be a number.' }),
    limit: Joi.number().integer().min(1).max(ROLE_PAGE_SIZE_MAX).default(ROLE_PAGE_SIZE_DEFAULT).label('Page size')
        .messages({ 'number.base': '{{#label}} must be a number.' }),
    // Case-insensitive "contains" search on the role name. Empty = no search.
    search: Joi.string()
        .max(RAW_INPUT_MAX_LENGTH)
        .allow('')
        .custom((value, helpers) => {
            const clean = sanitizeText(value);
            if (clean.length > ROLE_NAME_MAX_LENGTH) return helpers.error('string.max', { limit: ROLE_NAME_MAX_LENGTH });
            return clean;
        })
        .default('')
        .label('Search')
        .messages({ 'string.max': `{{#label}} must be at most ${ROLE_NAME_MAX_LENGTH} characters long.` }),
    status: Joi.string().valid(...ROLE_STATUS_FILTERS).default('all').label('Status')
        .messages({ 'any.only': '{{#label}} must be one of: all, A (active), I (inactive).' }),
    sortBy: Joi.string().valid(...ROLE_SORT_OPTIONS).default('newest').label('Sort')
        .messages({ 'any.only': `{{#label}} must be one of: ${ROLE_SORT_OPTIONS.join(', ')}.` }),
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
