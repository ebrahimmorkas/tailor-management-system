import os from 'node:os';
import pinoLogger from '../config/loggerConfig.js';
import { getRequestContext } from '../middlewares/requestContext.js';

// ---------------------------------------------------------------------------
// The app's logger. Four levels, every one called the same way:
//
//   logger.logDebug(message, meta?)       detail for development (cache hits, ...)
//   logger.logInfo(message, meta?)        normal events (server started, vendor created)
//   logger.logWarning(message, data?)     something failed but the request carries on
//   logger.logException(message, data?)   the request FAILED: answers it with a 500
//
// `data` for logWarning/logException may be an Error, or an object holding
// the Error under any key ({ error }, { err }, ...) plus extra fields.
// Warnings and exceptions are also saved to the ErrorLog collection.
// ---------------------------------------------------------------------------

// ErrorLog pulls in mongoose; it is imported on first use so the logger can
// be used by very early code before the model layer is loaded.
let errorLogModel = null;
async function getErrorLogModel() {
    if (!errorLogModel) errorLogModel = (await import('../models/ErrorLog.js')).default;
    return errorLogModel;
}

const SENSITIVE_KEY_PATTERN = /password|token|secret|otp|cvv|card|pin|authorization|cookie/i;
const MAX_STRING_LENGTH = 2000;
const MAX_DEPTH = 6;

// Masks sensitive keys, shortens very long strings and stops at a fixed
// depth, so request data stored in ErrorLog can never leak a secret or blow
// up the document size.
function redact(value, depth = 0) {
    if (depth > MAX_DEPTH) return '[TRUNCATED]';
    if (typeof value === 'string') {
        return value.length > MAX_STRING_LENGTH ? `${value.slice(0, MAX_STRING_LENGTH)}…[TRUNCATED]` : value;
    }
    if (Array.isArray(value)) return value.map((item) => redact(item, depth + 1));
    if (value && typeof value === 'object' && !(value instanceof Date)) {
        if (typeof value.toHexString === 'function') return value.toString(); // ObjectId
        const clone = {};
        for (const [key, val] of Object.entries(value)) {
            clone[key] = SENSITIVE_KEY_PATTERN.test(key) ? '[REDACTED]' : redact(val, depth + 1);
        }
        return clone;
    }
    return value;
}

// Normalises the shapes `data` comes in as - a bare Error, or an object
// holding the Error under `error` or any other key ({ err }, { fetchErr })
// - into { error, additionalData }.
function normalizeErrorData(data) {
    if (data instanceof Error) {
        return { error: data, additionalData: {} };
    }
    if (data && typeof data === 'object') {
        const errorKey = data.error instanceof Error
            ? 'error'
            : Object.keys(data).find((key) => data[key] instanceof Error);
        if (errorKey) {
            const { [errorKey]: error, ...additionalData } = data;
            return { error, additionalData };
        }
    }
    return { error: null, additionalData: data || {} };
}

// The error's `cause` chain (new Error('x', { cause })), at most 5 deep.
function collectCauses(error) {
    const causes = [];
    let cause = error?.cause;
    while (cause && causes.length < 5) {
        causes.push({
            name: cause.name || null,
            message: cause.message || String(cause),
            stack: cause.stack || null
        });
        cause = cause.cause;
    }
    return causes.length ? causes : undefined;
}

// Fire-and-forget: never awaited by the callers, and every failure is
// swallowed (written to pino only) so a database problem can never turn a
// logged error into an unhandled rejection or slow down the response.
async function persistErrorLog(message, error, additionalData, severity) {
    try {
        const ctx = getRequestContext();
        const req = ctx?.req || null;
        const { vendorId: explicitVendorId, ...restAdditionalData } = additionalData || {};
        const vendorId = explicitVendorId || req?.vendorId || null;

        const ErrorLog = await getErrorLogModel();
        // Mongoose buffers writes until it connects; skip instead of waiting
        // when the database is not connected at all (readyState 0).
        if (ErrorLog.db.readyState === 0) return;

        await ErrorLog.create({
            vendorId,
            message,
            severity,
            errorName: error?.name || null,
            errorMessage: error?.message || null,
            errorCode: error?.code !== undefined ? String(error.code) : null,
            stack: error?.stack || null,
            causes: collectCauses(error),
            environment: process.env.NODE_ENV || 'development',
            server: { hostname: os.hostname(), pid: process.pid },
            requestId: ctx?.requestId || null,
            request: req ? {
                method: req.method,
                url: req.originalUrl,
                hostname: req.hostname,
                ip: req.ip,
                userAgent: req.headers?.['user-agent'] || null,
                params: redact(req.params),
                query: redact(req.query),
                body: redact(req.body)
            } : null,
            user: req?.user ? {
                userId: req.user._id,
                role: req.user.role
            } : null,
            additionalData: Object.keys(restAdditionalData).length ? redact(restAdditionalData) : null
        });
    } catch (persistErr) {
        pinoLogger.error({ err: persistErr }, 'Failed to persist ErrorLog document');
    }
}

function writeLog(level, message, error, additionalData) {
    const meta = redact(additionalData || {});
    if (error) meta.err = error;
    pinoLogger[level](meta, message);
}

// The 500 body logException() sends: the usual { success, message, data }
// shape, with data.errorReference = the requestId stored on the ErrorLog so
// the frontend can show it and the developer can look the record up. The
// real error message is only included in development; a stack never is.
function buildExceptionResponse(requestId, message, error) {
    const isDevelopment = (process.env.NODE_ENV || 'development') === 'development';
    return {
        success: false,
        message: 'Something went wrong. Please try again.',
        data: {
            errorReference: requestId || null,
            ...(isDevelopment ? { errorDetails: error?.message || message } : {})
        }
    };
}

// Answers the in-flight request with a 500 unless something already answered
// it (or there is no request, e.g. a background job). Never throws.
function sendExceptionResponse(message, error) {
    try {
        const ctx = getRequestContext();
        const res = ctx?.res;
        if (!res || res.headersSent || res.writableEnded) return;
        res.status(500).json(buildExceptionResponse(ctx.requestId, message, error));
    } catch (sendErr) {
        pinoLogger.error({ err: sendErr }, 'Failed to send the exception response');
    }
}

function logDebug(message, meta = {}) {
    pinoLogger.debug(redact(meta), message);
}

function logInfo(message, meta = {}) {
    pinoLogger.info(redact(meta), message);
}

// Something went wrong but the request CARRIES ON (an email that failed to
// send, a Redis error with a database fallback, a background job): logs and
// saves an ErrorLog (severity WARNING) but never answers the request.
// Services use this.
function logWarning(message, data = {}) {
    const { error, additionalData } = normalizeErrorData(data);
    writeLog('warn', message, error, additionalData);
    persistErrorLog(message, error, additionalData, 'WARNING').catch(() => {});
}

// The request FAILED: logs, saves an ErrorLog (severity ERROR) and answers
// the request with a 500 + error reference. Controllers' and middlewares'
// catch blocks call only this - no `return res...` after it.
function logException(message, data = {}) {
    const { error, additionalData } = normalizeErrorData(data);
    writeLog('error', message, error, additionalData);

    // Not awaited on purpose - logException stays a synchronous call.
    persistErrorLog(message, error, additionalData, 'ERROR').catch(() => {});
    sendExceptionResponse(message, error);
}

// The process itself hit an error nobody caught. Logged and saved (FATAL);
// the caller decides whether the process exits.
async function logFatal(message, data = {}) {
    const { error, additionalData } = normalizeErrorData(data);
    writeLog('fatal', message, error, additionalData);
    await persistErrorLog(message, error, additionalData, 'FATAL').catch(() => {});
}

// One line per finished request: method, url, status and how long it took.
// Mounted right after requestContext in app.js.
function requestLogger(req, res, next) {
    const ctx = getRequestContext();
    const startedAt = ctx?.startedAt || process.hrtime.bigint();
    res.on('finish', () => {
        const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
        // 'finish' can fire outside the request's async context, so the ids
        // are added here rather than relying on the logger's mixin.
        const meta = {
            requestId: ctx?.requestId,
            ...(req.vendorId ? { vendorId: String(req.vendorId) } : {}),
            method: req.method,
            url: req.originalUrl,
            statusCode: res.statusCode,
            durationMs: Math.round(durationMs * 10) / 10
        };
        const message = `${req.method} ${req.originalUrl} ${res.statusCode}`;
        if (res.statusCode >= 500) pinoLogger.error(meta, message);
        else if (res.statusCode >= 400) pinoLogger.warn(meta, message);
        else pinoLogger.info(meta, message);
    });
    next();
}

export default {
    logDebug,
    logInfo,
    logWarning,
    logException,
    logFatal,
    requestLogger
};
