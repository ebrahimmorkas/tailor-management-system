import mongoose from 'mongoose';
import { auditFields } from './common/auditFields.js';

// One thing a user did: a record created / changed / deleted / marked
// active or inactive (with each changed field's old and new value), or a
// login / logout. Written by models/common/auditPlugin.js and
// auditTrailService; read only by the vendor's owner (Audit Trail page).
// Deleted automatically at expiresAt (TTL index) - the vendor's
// CompanyMaster.auditLogRetentionDays after it was recorded.

export const AUDIT_ACTIONS = Object.freeze(['CREATE', 'UPDATE', 'DELETE', 'ACTIVATE', 'DEACTIVATE', 'LOGIN', 'LOGOUT']);
export const AUDIT_CHANGES_MAX = 60;
export const AUDIT_VALUE_MAX_LENGTH = 300;

// The usual status / audit fields, without their indexes: log entries are
// written very often and never looked up by them, so the extra indexes
// would only cost storage and write time.
const unindexedAuditFields = Object.fromEntries(
    Object.entries(auditFields).map(([key, definition]) => [key, { ...definition, index: false }])
);

const changeSchema = new mongoose.Schema(
    {
        field: { type: String, required: true, maxlength: 200 },
        // Text (or a number / true-false) - long values are cut short.
        from: { type: mongoose.Schema.Types.Mixed, default: null },
        to: { type: mongoose.Schema.Types.Mixed, default: null }
    },
    { _id: false }
);

const auditLogSchema = new mongoose.Schema(
    {
        vendorId: {
            type: mongoose.Types.ObjectId,
            required: true,
            index: true
        },
        // Who did it (their name as it was then, so it reads well later).
        userId: { type: mongoose.Types.ObjectId, default: null },
        userName: { type: String, default: null, maxlength: 120 },
        userRole: { type: String, default: null, maxlength: 20 },
        action: { type: String, enum: AUDIT_ACTIONS, required: true },
        // What it was done to: the model's name (Order, Customer...) or AUTH.
        entity: { type: String, required: true, maxlength: 60 },
        entityId: { type: mongoose.Types.ObjectId, default: null },
        // "ORD-12", "Ali Khan" - how the record is known.
        entityLabel: { type: String, default: null, maxlength: 200 },
        changes: {
            type: [changeSchema],
            default: [],
            validate: [(list) => list.length <= AUDIT_CHANGES_MAX, `At most ${AUDIT_CHANGES_MAX} changes per entry.`]
        },
        // More changes than kept (only the first AUDIT_CHANGES_MAX are).
        moreChanges: { type: Number, default: 0, min: 0 },
        // Where it came from.
        method: { type: String, default: null, maxlength: 10 },
        path: { type: String, default: null, maxlength: 300 },
        ip: { type: String, default: null, maxlength: 64 },
        requestId: { type: String, default: null, maxlength: 64 },
        expiresAt: { type: Date, required: true },

        ...unindexedAuditFields
    },
    { timestamps: { createdAt: true, updatedAt: false }, versionKey: false }
);

// The page lists a vendor's newest first, filtered by user / record type /
// action; one record's own history uses entityId.
auditLogSchema.index({ vendorId: 1, createdAt: -1 });
auditLogSchema.index({ vendorId: 1, userId: 1, createdAt: -1 });
auditLogSchema.index({ vendorId: 1, entity: 1, createdAt: -1 });
auditLogSchema.index({ vendorId: 1, entityId: 1, createdAt: -1 });
// Deleted automatically once expiresAt has passed.
auditLogSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const AuditLog = mongoose.model('AuditLog', auditLogSchema);

export default AuditLog;
