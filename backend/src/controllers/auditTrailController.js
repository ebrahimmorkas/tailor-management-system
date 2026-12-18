import auditTrailService from '../services/auditTrailService.js';
import logger from '../utils/logger.js';
import common from '../utils/common.js';

// The vendor owner's Audit Trail. Raw ids never leave the server.

const encodeOrNull = (id) => (id ? common.encodeId(id) : null);
// Belt and braces: no database id ever leaves inside a value.
const RAW_ID = /\b[a-f0-9]{24}\b/gi;
const scrub = (value) => (typeof value === 'string' ? value.replace(RAW_ID, '…') : value ?? null);

const formatLog = (log) => {
    try {
        return {
            _id: common.encodeId(log._id),
            userId: encodeOrNull(log.userId),
            userName: log.userName || null,
            userRole: log.userRole || null,
            action: log.action,
            entity: log.entity,
            entityLabel: log.entityLabel || null,
            entityId: encodeOrNull(log.entityId),
            changes: (log.changes || []).map((c) => ({ field: c.field, from: scrub(c.from), to: scrub(c.to) })),
            moreChanges: log.moreChanges || 0,
            method: log.method || null,
            path: scrub(log.path || null),
            ip: log.ip || null,
            createdAt: log.createdAt
        };
    } catch (err) {
        throw err;
    }
};

const getLogs = async (req, res) => {
    try {
        const query = { ...req.query };
        if (req.query.userId) {
            query.userId = common.tryDecodeId(req.query.userId);
            if (!query.userId) return common.sendError(res, 400, 'Invalid user.');
        }
        if (req.query.entityId) {
            query.entityId = common.tryDecodeId(req.query.entityId);
            if (!query.entityId) return common.sendError(res, 400, 'Invalid record.');
        }
        const result = await auditTrailService.fetchLogs(req.vendorId, query);
        if (!result.isSuccess) return common.sendError(res, result.statusCode, result.message);
        return common.sendSuccess(res, result.statusCode, result.message, {
            logs: result.meta.logs.map(formatLog),
            pagination: result.meta.pagination,
            retentionDays: Number(req.companyMasterData?.auditLogRetentionDays) || 60
        });
    } catch (error) {
        logger.logException('auditTrailController: getLogs - Exception while fetching the audit trail', { error });
    }
};

const getFilterOptions = async (req, res) => {
    try {
        const result = await auditTrailService.fetchFilterOptions(req.vendorId);
        if (!result.isSuccess) return common.sendError(res, result.statusCode, result.message);
        return common.sendSuccess(res, result.statusCode, result.message, {
            users: result.meta.users.map((u) => ({ _id: common.encodeId(u._id), name: u.name || 'Unknown user', role: u.role || null })),
            entities: result.meta.entities
        });
    } catch (error) {
        logger.logException('auditTrailController: getFilterOptions - Exception while fetching the filters', { error });
    }
};

export default { getLogs, getFilterOptions };
