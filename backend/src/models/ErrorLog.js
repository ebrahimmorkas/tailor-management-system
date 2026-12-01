import mongoose from 'mongoose';
import { auditFields } from './common/auditFields.js';

// Written only by utils/logger.js (logException / logWarning) - never through
// a controller/service/route; read directly from the database by the developer.
const errorLogSchema = new mongoose.Schema({
    // null = the error happened outside any vendor's request (server start-up,
    // a background job, a request on an unknown domain) - still recorded.
    vendorId: {
        type: mongoose.Types.ObjectId,
        default: null,
        index: true
    },

    message: {
        type: String,
        required: true,
        trim: true
    },
    // ERROR = logException(): the request failed and the client was answered
    //         with a 500 carrying this record's requestId as the reference.
    // WARNING = logWarning(): something went wrong but the request carried on.
    // FATAL = the process itself hit an uncaught exception / unhandled rejection.
    severity: {
        type: String,
        enum: ['ERROR', 'WARNING', 'FATAL'],
        default: 'ERROR',
        index: true
    },
    errorName: { type: String, default: null },
    errorMessage: { type: String, default: null },
    errorCode: { type: String, default: null },
    stack: { type: String, default: null },
    // The error's `cause` chain (Error { cause }), outermost first.
    causes: {
        type: [{ name: String, message: String, stack: String, _id: false }],
        default: undefined
    },

    environment: { type: String, default: 'development' },
    server: {
        hostname: { type: String, default: null },
        pid: { type: Number, default: null }
    },

    // Correlates this record with the exact HTTP request (also sent to the
    // client as the X-Request-Id response header by requestContext.js).
    requestId: { type: String, default: null, index: true },
    request: {
        method: { type: String, default: null },
        url: { type: String, default: null },
        hostname: { type: String, default: null },
        ip: { type: String, default: null },
        userAgent: { type: String, default: null },
        params: { type: mongoose.Schema.Types.Mixed, default: null },
        query: { type: mongoose.Schema.Types.Mixed, default: null },
        // Redacted - see redact() in utils/logger.js.
        body: { type: mongoose.Schema.Types.Mixed, default: null }
    },
    user: {
        userId: { type: mongoose.Types.ObjectId, default: null },
        role: { type: String, default: null }
    },

    // Whatever extra fields a call site passed beyond the error, e.g.
    // logger.logException('Error creating order', { orderId, error }) keeps
    // orderId here. Also redacted.
    additionalData: { type: mongoose.Schema.Types.Mixed, default: null },

    // Edited by the developer while triaging (no API updates this).
    resolutionStatus: {
        type: String,
        enum: ['NEW', 'ACKNOWLEDGED', 'RESOLVED', 'IGNORED'],
        default: 'NEW',
        required: true,
        index: true
    },
    resolutionNotes: { type: String, default: null },

    ...auditFields
}, {
    timestamps: true
});

errorLogSchema.index({ vendorId: 1, createdAt: -1 });
errorLogSchema.index({ vendorId: 1, resolutionStatus: 1 });
// Old records are removed automatically after 90 days.
errorLogSchema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 24 * 60 * 60 });

export default mongoose.model('ErrorLog', errorLogSchema);
