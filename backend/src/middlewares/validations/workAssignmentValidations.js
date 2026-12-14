import Joi from 'joi';
import { sanitizeText } from './measurementMasterValidations.js';
import { encodedId } from './common/encodedIdValidations.js';
import { setKeyField, ORDER_LIMITS } from './orderValidations.js';
import {
    WORK_STATUS_VALUES,
    WORK_PRIORITY_VALUES,
    DEFAULT_WORK_PRIORITY,
    ASSIGNMENT_INSTRUCTIONS_MAX_LENGTH,
    ASSIGNMENT_NOTE_MAX_LENGTH
} from '../../models/WorkAssignment.js';
import { WORK_LOCATION_VALUES } from '../../models/WorkMaster.js';
import { DELIVERY_NOTE_MAX_LENGTH, DELIVERY_LINES_MAX } from '../../models/Order.js';

export const ASSIGNMENT_SORT_OPTIONS = ['newest', 'oldest', 'dueSoon', 'priority'];
export const ASSIGNMENT_STATUS_FILTERS = ['open', 'all', ...WORK_STATUS_VALUES];
export const ASSIGNMENT_PAGE_SIZE_DEFAULT = 20;
export const ASSIGNMENT_PAGE_SIZE_MAX = 100;
// Sets one assign / deliver request may cover (every set of a big order).
export const ASSIGN_LINES_MAX = 500;
const SEARCH_MAX_LENGTH = 100;
const RAW_TEXT_MAX_LENGTH = 3000;
const PAGE_MAX = 100000;
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const EARLIEST_DAY = '2000-01-01';
const LATEST_DAY = '2100-12-31';

// What the screens show for each limit (one source of truth).
export const WORK_ASSIGNMENT_LIMITS = Object.freeze({
    instructionsMaxLength: ASSIGNMENT_INSTRUCTIONS_MAX_LENGTH,
    noteMaxLength: ASSIGNMENT_NOTE_MAX_LENGTH,
    deliveryNoteMaxLength: DELIVERY_NOTE_MAX_LENGTH,
    piecesMax: ORDER_LIMITS.quantityMax
});

// A calendar day 'YYYY-MM-DD' that really exists (no 31 Feb), between
// EARLIEST_DAY and LATEST_DAY.
const day = (label) => Joi.string()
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

const optionalDay = (label) => day(label).allow(null, '').empty(['', null]).default(null);

// Optional free text, never markup or invisible characters; empty = null.
const optionalText = (label, maxLength) => Joi.string()
    .max(RAW_TEXT_MAX_LENGTH)
    .allow('', null)
    .custom((value, helpers) => {
        const clean = sanitizeText(value);
        if (clean.length > maxLength) return helpers.error('text.max');
        return clean || null;
    })
    .empty(['', null])
    .default(null)
    .label(label)
    .messages({
        'string.base': '{{#label}} must be text.',
        'string.max': `{{#label}} must be at most ${maxLength} characters long.`,
        'text.max': `{{#label}} must be at most ${maxLength} characters long.`
    });

// Instructions keep their line breaks (only markup / invisible characters go).
const instructions = Joi.string()
    .max(RAW_TEXT_MAX_LENGTH)
    .allow('', null)
    .custom((value, helpers) => {
        const clean = value
            .split('\n')
            .map((line) => sanitizeText(line))
            .join('\n')
            .replace(/\n{3,}/g, '\n\n')
            .trim();
        if (clean.length > ASSIGNMENT_INSTRUCTIONS_MAX_LENGTH) return helpers.error('text.max');
        return clean || null;
    })
    .empty(['', null])
    .default(null)
    .label('Instructions')
    .messages({
        'string.base': '{{#label}} must be text.',
        'string.max': `{{#label}} must be at most ${ASSIGNMENT_INSTRUCTIONS_MAX_LENGTH} characters long.`,
        'text.max': `{{#label}} must be at most ${ASSIGNMENT_INSTRUCTIONS_MAX_LENGTH} characters long.`
    });

const pieces = (label = 'Pieces') => Joi.number()
    .integer()
    .min(1)
    .max(ORDER_LIMITS.quantityMax)
    .label(label)
    .messages({
        'number.base': '{{#label}} must be a number.',
        'number.integer': '{{#label}} must be a whole number.',
        'number.min': '{{#label}} must be at least 1.',
        'number.max': `{{#label}} must be at most ${ORDER_LIMITS.quantityMax}.`,
        'number.unsafe': `{{#label}} must be at most ${ORDER_LIMITS.quantityMax}.`,
        'any.required': '{{#label}} is required.'
    });

const priority = Joi.string()
    .valid(...WORK_PRIORITY_VALUES)
    .default(DEFAULT_WORK_PRIORITY)
    .label('Priority')
    .messages({ 'any.only': `{{#label}} must be one of: ${WORK_PRIORITY_VALUES.join(', ')}.` });

const confirmFlag = (label) => Joi.boolean().default(false).label(label)
    .messages({ 'boolean.base': '{{#label}} must be true or false.' });

// One measurement set of the order and how many of its pieces.
const line = Joi.object({
    clothTypeId: encodedId('Cloth').required(),
    subTypeId: encodedId('Sub type').allow(null).default(null),
    setKey: setKeyField().required(),
    pieces: pieces().required()
});

// The same set twice in one request.
const sameSet = (a, b) => {
    try {
        return a.clothTypeId === b.clothTypeId && a.subTypeId === b.subTypeId && a.setKey === b.setKey;
    } catch (err) {
        throw err;
    }
};

const lines = (label, max) => Joi.array()
    .items(line)
    .min(1)
    .max(max)
    .unique(sameSet)
    .required()
    .label(label)
    .messages({
        'array.base': '{{#label}} must be a list.',
        'array.min': 'Pick at least one measurement and its pieces.',
        'array.max': `{{#label}} can have at most ${max} entries.`,
        'array.unique': 'The same measurement is picked twice.',
        'any.required': 'Pick at least one measurement and its pieces.'
    });

// End date not before the start date (when both are given).
const endNotBeforeStart = (value, helpers) => {
    try {
        if (value.startDate && value.endDate && value.endDate < value.startDate) return helpers.error('dates.order');
        return value;
    } catch (err) {
        throw err;
    }
};
const DATES_ORDER_MESSAGE = { 'dates.order': 'End date cannot be before the start date.' };

const planningKeys = {
    priority,
    startDate: optionalDay('Start date'),
    endDate: optionalDay('End date'),
    instructions
};

// POST /assign-work/:orderId
export const assignWorkSchema = Joi.object({
    workId: encodedId('Work').required(),
    workerId: encodedId('Worker').required(),
    lines: lines('Measurements', ASSIGN_LINES_MAX),
    ...planningKeys,
    // Handed over / given out right away, on givenDate (default today).
    handOver: Joi.boolean().default(false).label('Hand over now')
        .messages({ 'boolean.base': '{{#label}} must be true or false.' }),
    givenDate: Joi.when('handOver', { is: true, then: optionalDay('Given date'), otherwise: Joi.any().strip() }),
    // The user saw the "comes later in the flow" warning and goes ahead.
    confirmOutOfOrder: confirmFlag('Confirm out of order')
}).custom(endNotBeforeStart).messages(DATES_ORDER_MESSAGE);

// PATCH /set-item-flow/:orderId - flowId null = no flow.
export const setItemFlowSchema = Joi.object({
    clothTypeId: encodedId('Cloth').required(),
    flowId: encodedId('Flow').allow(null).default(null)
});

// PUT /update-assignment/:id - the whole editable part is sent.
export const updateAssignmentSchema = Joi.object({
    pieces: pieces().required(),
    ...planningKeys
}).custom(endNotBeforeStart).messages(DATES_ORDER_MESSAGE);

// PATCH /give-assignment/:id - default today.
export const giveAssignmentSchema = Joi.object({
    date: optionalDay('Given date')
});

// PATCH /receive-assignment/:id - pieces default = all left; date default today.
export const receiveAssignmentSchema = Joi.object({
    pieces: pieces().allow(null).default(null),
    date: optionalDay('Date'),
    note: optionalText('Note', ASSIGNMENT_NOTE_MAX_LENGTH)
});

// PATCH /cancel-assignment/:id
export const cancelAssignmentSchema = Joi.object({
    reason: optionalText('Reason', ASSIGNMENT_NOTE_MAX_LENGTH)
});

// PATCH /reassign-assignment/:id
export const reassignAssignmentSchema = Joi.object({
    workerId: encodedId('Worker').required(),
    note: optionalText('Note', ASSIGNMENT_NOTE_MAX_LENGTH)
});

// POST /deliver-order/:orderId
export const deliverOrderSchema = Joi.object({
    date: optionalDay('Delivery date'),
    note: optionalText('Note', DELIVERY_NOTE_MAX_LENGTH),
    lines: lines('Pieces to deliver', DELIVERY_LINES_MAX),
    // The user saw the "not finished" warning and goes ahead.
    confirmNotReady: confirmFlag('Confirm not ready')
});

// My Work: PATCH /complete/:id
export const completeMyWorkSchema = Joi.object({
    pieces: pieces().allow(null).default(null),
    note: optionalText('Note', ASSIGNMENT_NOTE_MAX_LENGTH)
});

export const idParamSchema = Joi.object({ id: encodedId('Id').required() });
export const orderIdParamSchema = Joi.object({ orderId: encodedId('Order').required() });
export const workIdParamSchema = Joi.object({ workId: encodedId('Work').required() });

const pageKeys = (defaultSize) => ({
    page: Joi.number().integer().min(1).max(PAGE_MAX).default(1).label('Page')
        .messages({ 'number.base': '{{#label}} must be a number.', 'number.max': `{{#label}} must be at most ${PAGE_MAX}.` }),
    limit: Joi.number().integer().min(1).max(ASSIGNMENT_PAGE_SIZE_MAX).default(defaultSize).label('Page size')
        .messages({ 'number.base': '{{#label}} must be a number.', 'number.max': `{{#label}} must be at most ${ASSIGNMENT_PAGE_SIZE_MAX}.` })
});

// GET /get-assignments
export const listAssignmentsQuerySchema = Joi.object({
    ...pageKeys(ASSIGNMENT_PAGE_SIZE_DEFAULT),
    // Order number (starts with), customer, worker or cloth (contains).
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
    workStatus: Joi.string().valid(...ASSIGNMENT_STATUS_FILTERS).default('open').label('Status')
        .messages({ 'any.only': `{{#label}} must be one of: ${ASSIGNMENT_STATUS_FILTERS.join(', ')}.` }),
    workId: encodedId('Work').allow('', null).empty(['', null]).default(null),
    workerId: encodedId('Worker').allow('', null).empty(['', null]).default(null),
    orderId: encodedId('Order').allow('', null).empty(['', null]).default(null),
    workLocation: Joi.string().valid('all', ...WORK_LOCATION_VALUES).default('all').label('In / Out House')
        .messages({ 'any.only': `{{#label}} must be one of: all, ${WORK_LOCATION_VALUES.join(', ')}.` }),
    priority: Joi.string().valid('all', ...WORK_PRIORITY_VALUES).default('all').label('Priority')
        .messages({ 'any.only': `{{#label}} must be one of: all, ${WORK_PRIORITY_VALUES.join(', ')}.` }),
    // Open work whose end date has passed.
    overdue: Joi.boolean().default(false).label('Overdue')
        .messages({ 'boolean.base': '{{#label}} must be true or false.' }),
    sortBy: Joi.string().valid(...ASSIGNMENT_SORT_OPTIONS).default('newest').label('Sort')
        .messages({ 'any.only': `{{#label}} must be one of: ${ASSIGNMENT_SORT_OPTIONS.join(', ')}.` })
});

// GET /my-work/get-my-work
export const myWorkQuerySchema = Joi.object({
    ...pageKeys(ASSIGNMENT_PAGE_SIZE_DEFAULT),
    view: Joi.string().valid('open', 'done').default('open').label('View')
        .messages({ 'any.only': '{{#label}} must be open or done.' })
});
