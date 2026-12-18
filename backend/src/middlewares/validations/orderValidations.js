import Joi from 'joi';
import { optionalDay } from './common/dayValidations.js';
import { CUSTOMER_EMAIL_MAX_LENGTH } from '../../models/Customer.js';
import { sanitizeText } from './measurementMasterValidations.js';
import { CUSTOMER_SEARCH_MODES, createCustomerSchema } from './customerValidations.js';
import { encodedId } from './common/encodedIdValidations.js';
import { PROFILE_NAME_MAX_LENGTH } from '../../models/CustomerMeasurement.js';
import { ORDER_NUMBER_MAX_LENGTH, FABRIC_SOURCES, PAYMENT_METHOD_VALUES, SET_KEY_MAX_LENGTH, ORDER_WORK_STAGE_VALUES } from '../../models/Order.js';

// What one order item may hold. A sub type (or a cloth without sub types) has
// 1..measurementSetsMax measurement sets, each with its own quantity,
// measurements, description, Embroidery / Makkhi tags and fabrics, and ONE
// amount for the whole sub type. The amount is worked out from the masters'
// prices (pieces x sub type price + tagged pieces x design price + meters x
// fabric price per meter) and can be typed over. The Create Order screen gets
// these from get-order-form-data, and createOrderSchema uses them (one source
// of truth). A cloth's quantity / subtotal are sums of its sub types.
export const ORDER_LIMITS = Object.freeze({
    // Different measurements within one sub type (e.g. 2 kurtas one size, 1 another).
    measurementSetsMax: 20,
    // Free text (e.g. "32", "32½", "32/34"), optional.
    measurementValueMaxLength: 50,
    // Optional free text per measurement set.
    descriptionMaxLength: 1000,
    // Embroidery / Makkhi tagged on one set, each kind counted on its own.
    // A tag's quantity is how many of the set's pieces use it (a piece has
    // at most one of each), so a kind's tags add up to at most the set's
    // quantity.
    designTagsMax: 20,
    // Required, whole number.
    quantityMin: 1,
    quantityMax: 9999,
    // A sub type's amount (calculated, or typed over): up to 2 decimals. Far
    // above one master price - it covers many pieces plus their designs.
    amountMin: 0,
    amountMax: 9999999999.99,
    amountDecimals: 2,
    // Fabrics of one set: rows of (fabric or the customer's own) x pieces x
    // meters for one piece; every piece has exactly one, so their pieces add
    // up to the set's quantity.
    fabricLinesMax: 20,
    // Meters for one piece: more than 0, up to 2 decimals.
    metersPerPieceMax: 1000,
    metersDecimals: 2,
    // Meters of their own cloth a customer brought for one fabric row.
    metersBroughtMax: 9999.99,
    // Rolls one fabric row is cut from (joined, e.g. 4 m + 4 m for 8 m).
    rollsPerFabricMax: 50,
    // Clothes in one order, and sub types of one cloth.
    clothesMax: 100,
    subTypesPerClothMax: 200,
    // Measurement values sent for one set.
    measurementsPerSetMax: 500,
    orderNumberMaxLength: ORDER_NUMBER_MAX_LENGTH
});

export const ORDER_CUSTOMER_PICKER_LIMIT_DEFAULT = 10;
export const ORDER_CUSTOMER_PICKER_LIMIT_MAX = 20;

// Hard cap on what is even looked at, before sanitizing.
const RAW_TEXT_MAX_LENGTH = 300;
const SEARCH_MAX_LENGTH = CUSTOMER_EMAIL_MAX_LENGTH;

// GET /search-customers - matched like the Customers list search (name,
// phone, WhatsApp, email, ITS when shown, bill number); active customers only.
export const searchOrderCustomersQuerySchema = Joi.object({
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
        .messages({
            'string.base': '{{#label}} must be text.',
            'string.max': `{{#label}} must be at most ${SEARCH_MAX_LENGTH} characters long.`
        }),
    searchMode: Joi.string().valid(...CUSTOMER_SEARCH_MODES).default('startsWith').label('Search mode')
        .messages({ 'any.only': '{{#label}} must be startsWith or contains.' }),
    limit: Joi.number()
        .integer()
        .min(1)
        .max(ORDER_CUSTOMER_PICKER_LIMIT_MAX)
        .default(ORDER_CUSTOMER_PICKER_LIMIT_DEFAULT)
        .label('Limit')
        .messages({
            'number.base': '{{#label}} must be a number.',
            'number.integer': '{{#label}} must be a whole number.',
            'number.min': '{{#label}} must be at least 1.',
            'number.max': `{{#label}} must be at most ${ORDER_CUSTOMER_PICKER_LIMIT_MAX}.`
        })
});

// POST /create-customer - exactly the Customers module's rules.
export const createOrderCustomerSchema = createCustomerSchema;

// ---------------------------------------------------------------------------
// POST /create-order
// Only what the user chose / typed travels: every price, name and calculated
// amount is worked out again on the server from the masters (the screen's
// figures are a preview). Ids are encoded - the controller decodes them.
// ---------------------------------------------------------------------------

const METERS_SCALE = 10 ** ORDER_LIMITS.metersDecimals;
const AMOUNT_SCALE = 10 ** ORDER_LIMITS.amountDecimals;
const EPSILON = 1e-6;

// A positive number with at most `scale` decimals, rounded so float noise
// never reaches the database.
const decimalNumber = (label, { max, scale, decimals }) => Joi.number()
    .greater(0)
    .max(max)
    .custom((value, helpers) => {
        const scaled = value * scale;
        if (Math.abs(scaled - Math.round(scaled)) > EPSILON) return helpers.error('decimal.places');
        return Math.round(scaled) / scale;
    })
    .label(label)
    .messages({
        'number.base': '{{#label}} must be a number.',
        'number.infinity': '{{#label}} must be a number.',
        'number.greater': '{{#label}} must be more than 0.',
        'number.max': `{{#label}} must be at most ${max}.`,
        'number.unsafe': `{{#label}} must be at most ${max}.`,
        'decimal.places': `{{#label}} can have at most ${decimals} decimals.`,
        'any.required': '{{#label}} is required.'
    });

const metersField = (label) => decimalNumber(label, {
    max: ORDER_LIMITS.metersPerPieceMax * ORDER_LIMITS.quantityMax,
    scale: METERS_SCALE,
    decimals: ORDER_LIMITS.metersDecimals
});

const wholeNumber = (label, min, max) => Joi.number()
    .integer()
    .min(min)
    .max(max)
    .label(label)
    .messages({
        'number.base': '{{#label}} must be a number.',
        'number.integer': '{{#label}} must be a whole number.',
        'number.min': `{{#label}} must be at least ${min}.`,
        'number.max': `{{#label}} must be at most ${max}.`,
        'number.unsafe': `{{#label}} must be at most ${max}.`,
        'any.required': '{{#label}} is required.'
    });

const list = (items, label, max, uniqueBy) => {
    let schema = Joi.array().items(items).max(max).label(label).messages({
        'array.base': `{{#label}} must be a list.`,
        'array.max': `{{#label}} can have at most ${max} entries.`,
        'array.unique': `{{#label}} lists the same entry twice.`,
        'array.min': `{{#label}} needs at least one entry.`,
        'any.required': '{{#label}} is required.'
    });
    if (uniqueBy) schema = schema.unique(uniqueBy);
    return schema;
};

const designTag = Joi.object({
    designId: encodedId('Design').required(),
    pieces: wholeNumber('Pieces', 1, ORDER_LIMITS.quantityMax).required()
});

const rollCut = Joi.object({
    rollId: encodedId('Roll').required(),
    meters: metersField('Meters from a roll').required()
});

const fabricLine = Joi.object({
    source: Joi.string().valid(...FABRIC_SOURCES).required().label('Fabric source')
        .messages({ 'any.only': '{{#label}} must be shop or customer.', 'any.required': '{{#label}} is required.' }),
    fabricId: Joi.when('source', {
        is: 'shop',
        then: encodedId('Fabric').required(),
        otherwise: Joi.valid(null).default(null).messages({ 'any.only': "The customer's own fabric has no fabric to pick." })
    }),
    pieces: wholeNumber('Pieces', 1, ORDER_LIMITS.quantityMax).required(),
    // Shop: required. Customer's fabric: optional (for reference only).
    metersPerPiece: Joi.when('source', {
        is: 'shop',
        then: decimalNumber('Meters for one piece', { max: ORDER_LIMITS.metersPerPieceMax, scale: METERS_SCALE, decimals: ORDER_LIMITS.metersDecimals }).required(),
        otherwise: decimalNumber('Meters for one piece', { max: ORDER_LIMITS.metersPerPieceMax, scale: METERS_SCALE, decimals: ORDER_LIMITS.metersDecimals })
            .allow(null).default(null)
    }),
    // Customer's fabric only: meters they brought to the shop. Optional, and
    // only compared with what is needed on the screen - never refused.
    metersBrought: Joi.when('source', {
        is: 'customer',
        then: decimalNumber('Meters brought', { max: ORDER_LIMITS.metersBroughtMax, scale: METERS_SCALE, decimals: ORDER_LIMITS.metersDecimals })
            .allow(null).default(null),
        otherwise: Joi.valid(null).default(null).messages({ 'any.only': "Meters brought is only for the customer's own fabric." })
    }),
    rolls: Joi.when('source', {
        is: 'shop',
        then: list(rollCut, 'Rolls', ORDER_LIMITS.rollsPerFabricMax, 'rollId').default([]),
        otherwise: Joi.array().max(0).default([]).messages({ 'array.max': "The customer's own fabric is not cut from your rolls." })
    })
});

const measurementValue = Joi.object({
    measurementId: encodedId('Measurement').required(),
    value: Joi.string().trim().min(1).max(ORDER_LIMITS.measurementValueMaxLength).required().label('Measurement value')
        .messages({
            'string.base': '{{#label}} must be text.',
            'string.empty': '{{#label}} is empty - leave it out instead.',
            'string.max': `{{#label}} must be at most ${ORDER_LIMITS.measurementValueMaxLength} characters long.`
        })
});

// A set's key as the order gave it (edit) - kept only when the order really
// has it in that block; anything else gets a new key on the server.
export const SET_KEY_PATTERN = /^[A-Za-z0-9_-]{8,32}$/;
export const setKeyField = (label = 'Measurement') => Joi.string().trim().max(SET_KEY_MAX_LENGTH).pattern(SET_KEY_PATTERN).label(label)
    .messages({
        'string.base': '{{#label}} is invalid. Please reload the page.',
        'string.empty': '{{#label}} is invalid. Please reload the page.',
        'string.max': '{{#label}} is invalid. Please reload the page.',
        'string.pattern.base': '{{#label}} is invalid. Please reload the page.',
        'any.required': '{{#label}} is required.'
    });

// What to do with the customer's saved measurements (Customer Measurements)
// for this set once the order is saved:
//   SKIP - leave them alone
//   SAVE - save the set's measurements + description to profileId (or, with
//          none, to the sub type's profile / a new one). scope: ALL = the
//          profile for every sub type sharing it; ONLY_THIS = this sub type
//          gets its own profile with these values.
//   name - a new profile's name (several profiles per sub type only).
export const PROFILE_SET_ACTIONS = Object.freeze(['SKIP', 'SAVE']);
export const PROFILE_SET_SCOPES = Object.freeze(['ALL', 'ONLY_THIS']);
const setProfile = Joi.object({
    action: Joi.string().valid(...PROFILE_SET_ACTIONS).required().label('Saved measurements action')
        .messages({ 'any.only': 'Saved measurements: choose to save or skip.' }),
    profileId: encodedId('Saved measurement').allow(null).default(null),
    scope: Joi.string().valid(...PROFILE_SET_SCOPES).default('ALL').label('Saved measurements scope')
        .messages({ 'any.only': 'Saved measurements: choose this sub type only, or every sub type sharing them.' }),
    name: Joi.string().trim().max(PROFILE_NAME_MAX_LENGTH).allow('', null).empty(['', null]).default(null)
        .label('Profile name')
        .messages({ 'string.max': `{{#label}} must be at most ${PROFILE_NAME_MAX_LENGTH} characters long.` })
}).allow(null).default(null);

const measurementSet = Joi.object({
    key: setKeyField().allow(null).default(null),
    profile: setProfile,
    quantity: wholeNumber('Quantity', ORDER_LIMITS.quantityMin, ORDER_LIMITS.quantityMax).required(),
    description: Joi.string().trim().max(ORDER_LIMITS.descriptionMaxLength).allow('', null).empty(['', null]).default(null)
        .label('Description')
        .messages({ 'string.max': `{{#label}} must be at most ${ORDER_LIMITS.descriptionMaxLength} characters long.` }),
    measurements: list(measurementValue, 'Measurements', ORDER_LIMITS.measurementsPerSetMax, 'measurementId').default([]),
    embroideries: list(designTag, 'Embroidery', ORDER_LIMITS.designTagsMax, 'designId').default([]),
    makkhis: list(designTag, 'Makkhi', ORDER_LIMITS.designTagsMax, 'designId').default([]),
    fabrics: list(fabricLine, 'Fabrics', ORDER_LIMITS.fabricLinesMax).default([])
});

// An optional amount of money: 0 up to amountMax, at most 2 decimals.
const optionalMoney = (label) => Joi.number()
    .min(ORDER_LIMITS.amountMin)
    .max(ORDER_LIMITS.amountMax)
    .custom((value, helpers) => {
        const scaled = value * AMOUNT_SCALE;
        if (Math.abs(scaled - Math.round(scaled)) > EPSILON) return helpers.error('decimal.places');
        return Math.round(scaled) / AMOUNT_SCALE;
    })
    .allow(null)
    .default(null)
    .label(label)
    .messages({
        'number.base': '{{#label}} must be a number.',
        'number.min': `{{#label}} cannot be below ${ORDER_LIMITS.amountMin}.`,
        'number.max': `{{#label}} must be at most ${ORDER_LIMITS.amountMax}.`,
        'number.unsafe': `{{#label}} must be at most ${ORDER_LIMITS.amountMax}.`,
        'decimal.places': `{{#label}} can have at most ${ORDER_LIMITS.amountDecimals} decimals.`
    });

const paymentMethod = (label) => Joi.string().valid(...PAYMENT_METHOD_VALUES).allow(null).default(null).label(label)
    .messages({ 'any.only': '{{#label}} must be GPay or Cash.', 'string.base': '{{#label}} must be GPay or Cash.' });

// Nothing here is compulsory. The service checks the advance against the
// order's total (worked out there). Left out on an edit = kept as saved.
const payment = Joi.object({
    advance: optionalMoney('Advance'),
    advanceMethod: paymentMethod('Advance payment method'),
    balanceMethod: paymentMethod('Remaining payment method')
}).label('Payment').messages({ 'object.base': '{{#label}} is invalid.' });

const orderBlock = Joi.object({
    // null = the cloth's own block (no sub types).
    subTypeId: encodedId('Sub type').allow(null).default(null),
    // Typed over the calculated amount; null = use the calculated one.
    amount: optionalMoney('Amount'),
    sets: list(measurementSet, 'Measurements', ORDER_LIMITS.measurementSetsMax).min(1).required()
});

const orderItem = Joi.object({
    clothTypeId: encodedId('Cloth').required(),
    includeEmbroidery: Joi.boolean().default(false),
    includeMakkhi: Joi.boolean().default(false),
    blocks: list(orderBlock, 'Sub types', ORDER_LIMITS.subTypesPerClothMax, 'subTypeId').min(1).required()
});

// What an order holds - shared by create and update.
const orderContentKeys = {
    customerId: encodedId('Customer').allow(null).default(null),
    items: list(orderItem, 'Clothes', ORDER_LIMITS.clothesMax, 'clothTypeId').min(1).required()
        .messages({ 'array.min': 'Select at least one cloth.', 'any.required': 'Select at least one cloth.' }),
    // The day promised to the customer (optional); not before the order date
    // - checked by the service.
    deliveryDate: optionalDay('Delivery date'),
    payment
};

export const createOrderSchema = Joi.object({
    // Manual order numbers only (auto = left out); checked against the
    // vendor's settings by the service.
    orderNumber: Joi.string().trim().uppercase().max(ORDER_NUMBER_MAX_LENGTH).allow('', null).empty(['', null]).default(null)
        .label('Order number')
        .messages({ 'string.max': `{{#label}} must be at most ${ORDER_NUMBER_MAX_LENGTH} characters long.` }),
    ...orderContentKeys
});

// PUT /update-order/:id - everything but the order number and date, which
// never change (sent anyway = refused, not silently ignored).
export const updateOrderSchema = Joi.object({
    ...orderContentKeys,
    orderNumber: Joi.any().forbidden().messages({ 'any.unknown': 'The order number cannot be changed.' }),
    orderDate: Joi.any().forbidden().messages({ 'any.unknown': 'The order date cannot be changed.' })
});

// GET /get-fabric-rolls/:id
export const orderFabricIdParamSchema = Joi.object({
    id: encodedId('Fabric id').required()
});

// /get-order/:id, /update-order/:id, /activate-order/:id, ...
export const orderIdParamSchema = Joi.object({
    id: encodedId('Order id').required()
});

// GET /get-order-fabric-rolls/:id/:fabricId - rolls for editing an order.
export const orderEditFabricRollsParamSchema = Joi.object({
    id: encodedId('Order id').required(),
    fabricId: encodedId('Fabric id').required()
});

// DELETE /delete-order/:id?returnToStock=true|false - "true" gives the
// fabric back; left out = false; anything else is refused, never guessed.
export const deleteOrderQuerySchema = Joi.object({
    returnToStock: Joi.boolean().default(false).label('Return to stock')
        .messages({ 'boolean.base': '{{#label}} must be true or false.' })
});

// ---------------------------------------------------------------------------
// GET /get-orders
// ---------------------------------------------------------------------------

export const ORDER_SORT_OPTIONS = Object.freeze(['newest', 'oldest', 'amountHigh', 'amountLow']);
export const ORDER_STATUS_FILTERS = Object.freeze(['all', 'A', 'I']);
export const ORDER_PAGE_SIZE_DEFAULT = 10;
export const ORDER_PAGE_SIZE_MAX = 100;
// The longest thing searched: a customer name / bill number / order number.
const LIST_SEARCH_MAX_LENGTH = 100;
const PAGE_MAX = 100000;
const EARLIEST_DATE = '2000-01-01';

export const listOrdersQuerySchema = Joi.object({
    page: Joi.number().integer().min(1).max(PAGE_MAX).default(1).label('Page')
        .messages({
            'number.base': '{{#label}} must be a number.',
            'number.integer': '{{#label}} must be a whole number.',
            'number.min': '{{#label}} must be at least 1.',
            'number.max': `{{#label}} must be at most ${PAGE_MAX}.`
        }),
    limit: Joi.number().integer().min(1).max(ORDER_PAGE_SIZE_MAX).default(ORDER_PAGE_SIZE_DEFAULT).label('Page size')
        .messages({
            'number.base': '{{#label}} must be a number.',
            'number.integer': '{{#label}} must be a whole number.',
            'number.min': '{{#label}} must be at least 1.',
            'number.max': `{{#label}} must be at most ${ORDER_PAGE_SIZE_MAX}.`
        }),
    // Matched against the order number, customer name, phone and bill number.
    search: Joi.string()
        .max(RAW_TEXT_MAX_LENGTH)
        .allow('')
        .custom((value, helpers) => {
            const clean = sanitizeText(value);
            if (clean.length > LIST_SEARCH_MAX_LENGTH) return helpers.error('string.max', { limit: LIST_SEARCH_MAX_LENGTH });
            return clean;
        })
        .default('')
        .label('Search')
        .messages({
            'string.base': '{{#label}} must be text.',
            'string.max': `{{#label}} must be at most ${LIST_SEARCH_MAX_LENGTH} characters long.`
        }),
    searchMode: Joi.string().valid(...CUSTOMER_SEARCH_MODES).default('startsWith').label('Search mode')
        .messages({ 'any.only': '{{#label}} must be startsWith or contains.' }),
    status: Joi.string().valid(...ORDER_STATUS_FILTERS).default('all').label('Status')
        .messages({ 'any.only': '{{#label}} must be one of: all, A (active), I (inactive).' }),
    sortBy: Joi.string().valid(...ORDER_SORT_OPTIONS).default('newest').label('Sort')
        .messages({ 'any.only': `{{#label}} must be one of: ${ORDER_SORT_OPTIONS.join(', ')}.` }),
    // Where the order is in its work (Pending, In work, Ready, Delivered).
    workStage: Joi.string().valid('all', ...ORDER_WORK_STAGE_VALUES).default('all').label('Work stage')
        .messages({ 'any.only': `{{#label}} must be one of: all, ${ORDER_WORK_STAGE_VALUES.join(', ')}.` }),
    // Order-date range, both inclusive.
    fromDate: Joi.date().iso().min(EARLIEST_DATE).label('From date')
        .messages({
            'date.format': '{{#label}} must be a valid ISO date.',
            'date.base': '{{#label}} must be a valid date.',
            'date.min': '{{#label}} is too far in the past.'
        }),
    toDate: Joi.date().iso().min(EARLIEST_DATE)
        .when('fromDate', { is: Joi.exist(), then: Joi.date().min(Joi.ref('fromDate')) })
        .label('To date')
        .messages({
            'date.format': '{{#label}} must be a valid ISO date.',
            'date.base': '{{#label}} must be a valid date.',
            'date.min': '{{#label}} cannot be before From date.'
        })
});
