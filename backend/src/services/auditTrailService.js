import mongoose from 'mongoose';
import AuditLog, { AUDIT_CHANGES_MAX, AUDIT_VALUE_MAX_LENGTH } from '../models/AuditLog.js';
import { getRequestContext } from '../middlewares/requestContext.js';
import logger from '../utils/logger.js';
import common from '../utils/common.js';

// Audit Trail: who changed what. Entries come from models/common/
// auditPlugin.js (every create / update / delete / status change made
// during a signed-in user's request) and from login / logout. Only
// recorded while the feature is on in BOTH masters for the vendor.

export const AUDIT_ENTITY_AUTH = 'AUTH';
const DEFAULT_RETENTION_DAYS = 60;
const DAY_MS = 24 * 60 * 60 * 1000;

// How each record type is shown (model name -> label). Anything else shows
// its model name.
export const ENTITY_LABELS = Object.freeze({
    [AUDIT_ENTITY_AUTH]: 'Login / logout',
    Customer: 'Customer',
    CustomerMeasurement: 'Customer measurements',
    Order: 'Order',
    WorkAssignment: 'Work assignment',
    WorkMaster: 'Work Master',
    FlowMaster: 'Flow Master',
    ClothType: 'Type of cloth',
    ClothSubType: 'Sub type of cloth',
    MeasurementMaster: 'Measurement Master',
    EmbroideryMaster: 'Embroidery Master',
    MakkhiMaster: 'Makkhi Master',
    FabricMaster: 'Fabric Master',
    FabricRoll: 'Fabric roll',
    FabricStockEntry: 'Fabric stock entry',
    Role: 'Role',
    User: 'User',
    CompanySettings: 'Company Settings',
    CompanyMaster: 'Company plan'
});

// Bookkeeping fields - their change says nothing to a reader.
const IGNORED_FIELDS = new Set([
    '_id', '__v', 'vendorId', 'createdAt', 'updatedAt', 'createdBy', 'updatedBy', 'deletedBy', 'deletedAt',
    'activeMarkedBy', 'inActiveMarkedBy', 'activeMarkedDate', 'inActiveMarkedDate', 'history', 'nameKey', 'searchText'
]);
// Never stored - only that it changed.
const SECRET_FIELD = /pass(word)?|token|secret|otp|hash|salt|apikey|credential/i;
const HIDDEN_VALUE = '(hidden)';
// Fields that name a record, best first.
const LABEL_FIELDS = ['orderNumber', 'billNumber', 'name', 'rollNumber', 'code', 'title', 'companyName', 'email', 'phoneNumber'];
const NEST_DEPTH = 2;

const isPlainObject = (value) => {
    try {
        return !!value && typeof value === 'object' && !Array.isArray(value)
            && !(value instanceof Date) && !(value instanceof mongoose.Types.ObjectId) && !Buffer.isBuffer(value)
            && value._bsontype === undefined;
    } catch (err) {
        throw err;
    }
};

const cut = (text) => {
    try {
        return text.length > AUDIT_VALUE_MAX_LENGTH ? `${text.slice(0, AUDIT_VALUE_MAX_LENGTH - 1)}…` : text;
    } catch (err) {
        throw err;
    }
};

const isObjectId = (value) => {
    try {
        return value instanceof mongoose.Types.ObjectId || value?._bsontype === 'ObjectId';
    } catch (err) {
        throw err;
    }
};

// Database ids are never kept in a log (they mean nothing to a reader and
// must not leave the server): keys naming one are left out of objects.
const ID_KEY = /(^_id$|Id$|Ids$)/;
const withoutIds = (key, value) => (ID_KEY.test(key) ? undefined : value);
const countText = (count, noun) => `${count} ${noun}${count === 1 ? '' : 's'}`;

/** A value as stored in a log: text / number / true-false / null; ids and long lists summed up. */
const storedValue = (value) => {
    try {
        if (value === undefined || value === null || value === '') return null;
        if (typeof value === 'number' || typeof value === 'boolean') return value;
        if (value instanceof Date) return value.toISOString();
        if (typeof value === 'string') return cut(value);
        if (isObjectId(value)) return '(linked record)';
        if (Array.isArray(value)) {
            if (value.length === 0) return null;
            if (value.every(isObjectId)) return countText(value.length, 'linked record');
            const text = JSON.stringify(value, withoutIds);
            return text.length > AUDIT_VALUE_MAX_LENGTH ? `[${countText(value.length, 'item')}]` : text;
        }
        return cut(JSON.stringify(value, withoutIds));
    } catch (err) {
        throw err;
    }
};

/** Comparable form of a value (null for empty). */
const comparable = (value) => {
    try {
        if (value === undefined || value === null || value === '') return null;
        if (Array.isArray(value) && value.length === 0) return null;
        if (value instanceof Date) return value.toISOString();
        if (typeof value === 'object') return JSON.stringify(value);
        return String(value);
    } catch (err) {
        throw err;
    }
};

/** { 'payment.advance': value, ... } - plain objects opened up to NEST_DEPTH levels. */
const flatten = (doc, prefix = '', depth = 0, out = {}) => {
    try {
        if (!doc) return out;
        Object.keys(doc).forEach((key) => {
            if (depth === 0 && IGNORED_FIELDS.has(key)) return;
            const path = prefix ? `${prefix}.${key}` : key;
            const value = doc[key];
            if (isPlainObject(value) && depth < NEST_DEPTH) flatten(value, path, depth + 1, out);
            else out[path] = value;
        });
        return out;
    } catch (err) {
        throw err;
    }
};

/**
 * Each field that differs: [{ field, from, to }] (before / after null for a
 * create / delete), and how many more there were beyond the limit.
 */
export const buildChanges = (before, after) => {
    try {
        const old = flatten(before);
        const now = flatten(after);
        const fields = [...new Set([...Object.keys(old), ...Object.keys(now)])];
        const changes = [];
        fields.forEach((field) => {
            if (comparable(old[field]) === comparable(now[field])) return;
            const secret = SECRET_FIELD.test(field);
            changes.push({
                field,
                from: secret && old[field] ? HIDDEN_VALUE : storedValue(old[field]),
                to: secret && now[field] ? HIDDEN_VALUE : storedValue(now[field])
            });
        });
        return { changes: changes.slice(0, AUDIT_CHANGES_MAX), moreChanges: Math.max(changes.length - AUDIT_CHANGES_MAX, 0) };
    } catch (err) {
        throw err;
    }
};

/** How the record is known ("ORD-12", "Ali Khan"). */
export const labelOf = (doc) => {
    try {
        if (!doc) return null;
        // A customer: "Ali Khan (Bill 12)".
        if (doc.billNumber !== undefined && doc.billNumber !== null && doc.name) return cut(`${doc.name} (Bill ${doc.billNumber})`).slice(0, 200);
        const field = LABEL_FIELDS.find((key) => doc[key] !== undefined && doc[key] !== null && doc[key] !== '');
        return field ? cut(String(doc[field])).slice(0, 200) : null;
    } catch (err) {
        throw err;
    }
};

/** CREATE / DELETE / ACTIVATE / DEACTIVATE / UPDATE, from the status before and after. */
export const actionOf = (before, after) => {
    try {
        if (!before) return 'CREATE';
        if (!after) return 'DELETE';
        if (before.status !== after.status) {
            if (after.status === 'D') return 'DELETE';
            if (after.status === 'A') return 'ACTIVATE';
            if (after.status === 'I') return 'DEACTIVATE';
        }
        return 'UPDATE';
    } catch (err) {
        throw err;
    }
};

/** Whether the vendor records (and the owner reads) an audit trail. */
export const isAuditOn = (websiteMasterData, companyMasterData) => {
    try {
        return websiteMasterData?.isAuditTrailFeatureOn === true && companyMasterData?.isAuditTrailFeatureOn === true;
    } catch (err) {
        throw err;
    }
};

/**
 * Who / where of the request being served, when it is recorded: a signed-in
 * user of a vendor with the Audit Trail on. null = record nothing.
 */
export const currentAuditContext = () => {
    try {
        const req = getRequestContext()?.req;
        if (!req?.user?._id || !req.vendorId) return null;
        if (!isAuditOn(req.websiteMasterData, req.companyMasterData)) return null;
        return requestDetails(req, req.user, req.authUser?.name);
    } catch (err) {
        throw err;
    }
};

// The who / where of one request (also used for login, before req.user exists).
const requestDetails = (req, user, userName) => {
    try {
        const days = Number(req.companyMasterData?.auditLogRetentionDays) || DEFAULT_RETENTION_DAYS;
        return {
            vendorId: req.vendorId,
            userId: user?._id || null,
            userName: userName || null,
            userRole: user?.role || null,
            method: req.method || null,
            path: (req.originalUrl || '').split('?')[0].slice(0, 300) || null,
            ip: (req.ip || '').slice(0, 64) || null,
            requestId: getRequestContext()?.requestId || null,
            retentionDays: days
        };
    } catch (err) {
        throw err;
    }
};

const settle = (promise) => promise.then((value) => ({ value }), (error) => ({ error }));

const entryOf = (ctx, { action, entity, entityId = null, entityLabel = null, changes = [], moreChanges = 0 }) => {
    try {
        const { retentionDays, ...who } = ctx;
        return {
            ...who,
            action,
            entity,
            entityId,
            entityLabel,
            changes,
            moreChanges,
            status: 'A',
            createdBy: who.userId,
            expiresAt: new Date(Date.now() + retentionDays * DAY_MS)
        };
    } catch (err) {
        throw err;
    }
};

/**
 * Saves entries without holding up the request; a failure is only logged
 * (the user's own change has already been made).
 */
const writeEntries = (entries) => {
    try {
        if (!entries.length) return;
        settle(AuditLog.insertMany(entries, { ordered: false, lean: true })).then((outcome) => {
            if (outcome.error) logger.logWarning('auditTrailService: writeEntries - audit entries not saved', { error: outcome.error, count: entries.length });
        });
    } catch (err) {
        throw err;
    }
};

/**
 * Records what happened to records of one model.
 * @param {Object} ctx - currentAuditContext()
 * @param {string} entity - the model's name
 * @param {Array<{ before: Object|null, after: Object|null }>} pairs
 */
const recordChanges = (ctx, entity, pairs) => {
    try {
        const entries = [];
        pairs.forEach(({ before, after }) => {
            if (!before && !after) return;
            const action = actionOf(before, after);
            const { changes, moreChanges } = action === 'DELETE' && !after
                ? buildChanges(before, null)
                : buildChanges(before, after);
            if (action === 'UPDATE' && changes.length === 0) return;
            const doc = after || before;
            entries.push(entryOf(ctx, { action, entity, entityId: doc._id || null, entityLabel: labelOf(doc), changes, moreChanges }));
        });
        writeEntries(entries);
    } catch (err) {
        throw err;
    }
};

/** A login / logout (req.user may not be set yet at login - pass the user). */
const recordAuthEvent = (req, action, user) => {
    try {
        if (!user?._id || !req.vendorId) return;
        if (user.vendorId && String(user.vendorId) !== String(req.vendorId)) return;
        if (!isAuditOn(req.websiteMasterData, req.companyMasterData)) return;
        const ctx = requestDetails(req, user, user.name);
        writeEntries([entryOf(ctx, { action, entity: AUDIT_ENTITY_AUTH, entityId: user._id, entityLabel: user.name || user.email || null })]);
    } catch (err) {
        throw err;
    }
};

// --- Reading (the owner's Audit Trail page) ---------------------------------

const LIST_PROJECTION = {
    userId: 1, userName: 1, userRole: 1, action: 1, entity: 1, entityId: 1, entityLabel: 1,
    changes: 1, moreChanges: 1, method: 1, path: 1, ip: 1, createdAt: 1
};
const USERS_LIST_MAX = 300;

const escapeRegex = (text) => {
    try {
        return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    } catch (err) {
        throw err;
    }
};

/**
 * A page of the vendor's log, newest first.
 * @param {Object} query - { page, limit, userId, entity, action, entityId, search, fromDate, toDate } (ids decoded)
 */
const fetchLogs = async (vendorId, query) => {
    try {
        const filter = { vendorId };
        if (query.userId) filter.userId = query.userId;
        if (query.entity) filter.entity = query.entity;
        if (query.action) filter.action = query.action;
        if (query.entityId) filter.entityId = query.entityId;
        if (query.search) filter.entityLabel = { $regex: `^${escapeRegex(query.search)}`, $options: 'i' };
        if (query.fromDate || query.toDate) {
            filter.createdAt = {};
            if (query.fromDate) filter.createdAt.$gte = query.fromDate;
            if (query.toDate) filter.createdAt.$lte = query.toDate;
        }
        const skip = (query.page - 1) * query.limit;
        const [logs, total] = await Promise.all([
            AuditLog.find(filter, LIST_PROJECTION).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(query.limit).lean(),
            AuditLog.countDocuments(filter)
        ]);
        return common.returnResult(true, 200, 'Audit trail fetched successfully', {
            logs,
            pagination: { page: query.page, limit: query.limit, total, totalPages: Math.max(Math.ceil(total / query.limit), 1) }
        });
    } catch (err) {
        throw err;
    }
};

/** The filters' choices: the users and record types the log holds. */
const fetchFilterOptions = async (vendorId) => {
    try {
        const [users, entities] = await Promise.all([
            AuditLog.aggregate([
                { $match: { vendorId: new mongoose.Types.ObjectId(String(vendorId)), userId: { $ne: null } } },
                { $sort: { createdAt: -1 } },
                { $group: { _id: '$userId', name: { $first: '$userName' }, role: { $first: '$userRole' } } },
                { $sort: { name: 1 } },
                { $limit: USERS_LIST_MAX }
            ]),
            AuditLog.distinct('entity', { vendorId })
        ]);
        return common.returnResult(true, 200, 'Audit trail filters fetched successfully', {
            users,
            entities: entities.map((entity) => ({ value: entity, label: ENTITY_LABELS[entity] || entity }))
                .sort((a, b) => a.label.localeCompare(b.label))
        });
    } catch (err) {
        throw err;
    }
};

export default {
    currentAuditContext,
    recordChanges,
    recordAuthEvent,
    fetchLogs,
    fetchFilterOptions,
    isAuditOn,
    ENTITY_LABELS
};
