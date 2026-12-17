import Joi from 'joi';
import { sanitizeText } from './measurementMasterValidations.js';
import { precedenceField } from './common/precedenceValidations.js';
import { requiredPriceField, optionalPriceField } from './common/priceValidations.js';
import { CLOTH_TYPE_NAME_MIN_LENGTH, CLOTH_TYPE_NAME_MAX_LENGTH, SKIPPED_WORKS_MAX } from '../../models/ClothType.js';
import { CLOTH_SUB_TYPE_NAME_MIN_LENGTH, CLOTH_SUB_TYPE_NAME_MAX_LENGTH } from '../../models/ClothSubType.js';

export const CLOTH_SORT_OPTIONS = ['precedence', 'newest', 'oldest', 'nameAsc', 'nameDesc', 'recentlyUpdated'];
export const CLOTH_STATUS_FILTERS = ['all', 'A', 'I'];
export const CLOTH_PAGE_SIZE_DEFAULT = 10;
export const CLOTH_PAGE_SIZE_MAX = 100;

// Hard cap on what is even looked at, before sanitizing.
const RAW_INPUT_MAX_LENGTH = 500;

// Any characters, but never markup or invisible characters (sanitizeText),
// stored as cleaned.
const sanitizedName = (label, min, max) => Joi.string()
    .max(RAW_INPUT_MAX_LENGTH)
    .custom((value, helpers) => {
        const clean = sanitizeText(value);
        if (clean.length < min) return helpers.error('clothName.empty');
        if (clean.length > max) return helpers.error('clothName.max');
        return clean;
    })
    .required()
    .label(label)
    .messages({
        'string.base': '{{#label}} must be text.',
        'string.empty': '{{#label}} is required.',
        'string.max': `{{#label}} must be at most ${max} characters long.`,
        'any.required': '{{#label}} is required.',
        'clothName.empty': '{{#label}} must contain at least one visible character.',
        'clothName.max': `{{#label}} must be at most ${max} characters long.`
    });

// Ids travel encoded (common.encodeId - base64url). The controller decodes
// them; this only rejects anything that cannot possibly be one.
const encodedId = (label) => Joi.string()
    .trim()
    .pattern(/^[A-Za-z0-9_-]{16,128}$/)
    .label(label)
    .messages({
        'string.base': '{{#label}} is invalid.',
        'string.empty': '{{#label}} is required.',
        'string.pattern.base': '{{#label}} is invalid.',
        'any.required': '{{#label}} is required.'
    });

const typeName = () => sanitizedName('Type name', CLOTH_TYPE_NAME_MIN_LENGTH, CLOTH_TYPE_NAME_MAX_LENGTH);
const subTypeName = () => sanitizedName('Sub type name', CLOTH_SUB_TYPE_NAME_MIN_LENGTH, CLOTH_SUB_TYPE_NAME_MAX_LENGTH);
// A type's price is optional (its sub types may carry the prices); every sub
// type has one.
const typePrice = () => optionalPriceField('Price');
const subTypePrice = () => requiredPriceField('Sub type price');

// page / limit / search / status / sortBy / created-date range - same as
// Measurement Master, default order = the vendor's precedence.
const listQueryFields = (searchMax) => ({
    page: Joi.number().integer().min(1).max(100000).default(1).label('Page')
        .messages({ 'number.base': '{{#label}} must be a number.' }),
    limit: Joi.number().integer().min(1).max(CLOTH_PAGE_SIZE_MAX).default(CLOTH_PAGE_SIZE_DEFAULT).label('Page size')
        .messages({ 'number.base': '{{#label}} must be a number.' }),
    // Case-insensitive "contains" search on the name. Empty = no search.
    search: Joi.string()
        .max(RAW_INPUT_MAX_LENGTH)
        .allow('')
        .custom((value, helpers) => {
            const clean = sanitizeText(value);
            if (clean.length > searchMax) return helpers.error('string.max', { limit: searchMax });
            return clean;
        })
        .default('')
        .label('Search')
        .messages({ 'string.max': `{{#label}} must be at most ${searchMax} characters long.` }),
    status: Joi.string().valid(...CLOTH_STATUS_FILTERS).default('all').label('Status')
        .messages({ 'any.only': '{{#label}} must be one of: all, A (active), I (inactive).' }),
    sortBy: Joi.string().valid(...CLOTH_SORT_OPTIONS).default('precedence').label('Sort')
        .messages({ 'any.only': `{{#label}} must be one of: ${CLOTH_SORT_OPTIONS.join(', ')}.` }),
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

// ----- Types --------------------------------------------------------------

// Most sub types one form may send - the vendor's per-type limit is checked
// by the service; this only stops an absurd body.
export const SUB_TYPES_IN_FORM_MAX = 200;

const subTypeListMessages = {
    'array.base': '{{#label}} must be a list.',
    'array.max': `{{#label}} can have at most ${SUB_TYPES_IN_FORM_MAX} entries.`,
    'array.unique': '{{#label}} contains the same name twice.'
};

// The sub types to create with a new type, in order: { name, price }.
const newSubTypeList = Joi.array()
    .items(Joi.object({
        name: subTypeName(),
        price: subTypePrice()
    }).label('Sub type'))
    .max(SUB_TYPES_IN_FORM_MAX)
    .unique((a, b) => a.name.toLowerCase() === b.name.toLowerCase())
    .label('Sub types')
    .messages(subTypeListMessages);

// A type's whole sub type list after editing, in order: an entry with an id
// is an existing sub type (updated when its name or price changed), one
// without is new; an existing sub type left out is deleted.
const editedSubTypeList = Joi.array()
    .items(Joi.object({
        id: encodedId('Sub type'),
        name: subTypeName(),
        price: subTypePrice()
    }).label('Sub type'))
    .max(SUB_TYPES_IN_FORM_MAX)
    .unique((a, b) => a.name.toLowerCase() === b.name.toLowerCase())
    .unique((a, b) => !!a.id && a.id === b.id)
    .label('Sub types')
    .messages(subTypeListMessages);

// The Work Master works this cloth skips (encoded ids), each once. Whether
// each is a live work of the vendor is checked by the service. Empty = the
// cloth goes through every work.
const skippedWorkList = Joi.array()
    .items(encodedId('Skipped work').messages({
        'string.pattern.base': 'A work picked to skip is invalid. Reload the page and pick it again.'
    }))
    .max(SKIPPED_WORKS_MAX)
    .unique()
    .label('Works not needed')
    .messages({
        'array.base': '{{#label}} must be a list.',
        'array.max': `{{#label}} can have at most ${SKIPPED_WORKS_MAX} works.`,
        'array.unique': '{{#label}} has the same work twice.',
        'array.sparse': '{{#label}} cannot contain empty entries.'
    });

// POST /create-type  { name, price?, precedence?, subTypes?, skippedWorkIds? }
// (no precedence / past the end = last; no skippedWorkIds = skips nothing)
export const createClothTypeSchema = Joi.object({
    name: typeName(),
    price: typePrice(),
    precedence: precedenceField('Precedence'),
    subTypes: newSubTypeList,
    skippedWorkIds: skippedWorkList.default([])
});

// PUT /update-type/:id  { name, price?, precedence?, subTypes?, skippedWorkIds? }
// (the whole record: no price = cleared; no precedence = keep its place; no
// subTypes = sub types left as they are; no skippedWorkIds = skipped works
// left as they are, [] = skips nothing)
export const updateClothTypeSchema = Joi.object({
    name: typeName(),
    price: typePrice(),
    precedence: precedenceField('Precedence'),
    subTypes: editedSubTypeList,
    skippedWorkIds: skippedWorkList
});

// /:id routes (types and sub types)
export const clothIdParamSchema = Joi.object({
    id: encodedId('Id').required()
});

// GET /get-types
export const listClothTypesQuerySchema = Joi.object(listQueryFields(CLOTH_TYPE_NAME_MAX_LENGTH));

// ----- Sub types ----------------------------------------------------------

// POST /create-sub-type  { typeId, name, price, precedence? }
export const createClothSubTypeSchema = Joi.object({
    typeId: encodedId('Type').required(),
    name: subTypeName(),
    price: subTypePrice(),
    precedence: precedenceField('Precedence')
});

// PUT /update-sub-type/:id  { name, price, precedence?, typeId? }
// A different typeId moves the sub type to that type (placed last there;
// precedence is then ignored).
export const updateClothSubTypeSchema = Joi.object({
    typeId: encodedId('Type'),
    name: subTypeName(),
    price: subTypePrice(),
    precedence: precedenceField('Precedence')
});

// GET /get-sub-types?typeId=...
export const listClothSubTypesQuerySchema = Joi.object({
    typeId: encodedId('Type').required(),
    ...listQueryFields(CLOTH_SUB_TYPE_NAME_MAX_LENGTH)
});

// GET /get-sub-type-usage?typeId=...
export const clothSubTypeUsageQuerySchema = Joi.object({
    typeId: encodedId('Type').required()
});
