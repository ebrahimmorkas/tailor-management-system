import Joi from 'joi';
import { encodedId } from './common/encodedIdValidations.js';
import { sanitizeText } from './measurementMasterValidations.js';
import { AUDIT_ACTIONS } from '../../models/AuditLog.js';

export const AUDIT_PAGE_SIZE_DEFAULT = 20;
export const AUDIT_PAGE_SIZE_MAX = 100;
const SEARCH_MAX_LENGTH = 100;

// GET /get-logs - every filter optional; newest first.
export const getAuditLogsQuerySchema = Joi.object({
    page: Joi.number().integer().min(1).max(100000).default(1).label('Page')
        .messages({ 'number.base': '{{#label}} must be a number.' }),
    limit: Joi.number().integer().min(1).max(AUDIT_PAGE_SIZE_MAX).default(AUDIT_PAGE_SIZE_DEFAULT).label('Page size')
        .messages({ 'number.base': '{{#label}} must be a number.' }),
    userId: encodedId('User').allow('').empty('').default(null),
    // A model name (Order, Customer...) or AUTH.
    entity: Joi.string().trim().pattern(/^[A-Za-z]{1,60}$/).allow('').empty('').default(null).label('Record type')
        .messages({ 'string.pattern.base': '{{#label}} is invalid.' }),
    action: Joi.string().valid(...AUDIT_ACTIONS).allow('').empty('').default(null).label('Action')
        .messages({ 'any.only': '{{#label}} is invalid.' }),
    entityId: encodedId('Record').allow('').empty('').default(null),
    // Matched against the start of the record's name / number.
    search: Joi.string().max(SEARCH_MAX_LENGTH * 2).allow('')
        .custom((value, helpers) => {
            const clean = sanitizeText(value);
            if (clean.length > SEARCH_MAX_LENGTH) return helpers.error('string.max', { limit: SEARCH_MAX_LENGTH });
            return clean;
        })
        .default('')
        .label('Search')
        .messages({ 'string.base': '{{#label}} must be text.', 'string.max': `{{#label}} must be at most ${SEARCH_MAX_LENGTH} characters long.` }),
    fromDate: Joi.date().iso().min('2000-01-01').label('From date')
        .messages({ 'date.format': '{{#label}} must be a valid ISO date.', 'date.base': '{{#label}} must be a valid date.', 'date.min': '{{#label}} is too far back.' }),
    toDate: Joi.date().iso()
        .when('fromDate', { is: Joi.exist(), then: Joi.date().min(Joi.ref('fromDate')) })
        .label('To date')
        .messages({
            'date.format': '{{#label}} must be a valid ISO date.',
            'date.base': '{{#label}} must be a valid date.',
            'date.min': '{{#label}} must be on or after the from date.'
        })
});
