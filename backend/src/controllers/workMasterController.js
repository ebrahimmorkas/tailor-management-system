import workMasterService from '../services/workMasterService.js';
import logger from '../utils/logger.js';
import common from '../utils/common.js';

export const FEATURE_FLAG = 'isWorkMasterFeatureOn';

// Raw ids never leave the server - only the encoded _id and plain fields.
const formatWork = (work) => {
    try {
        return {
            _id: common.encodeId(work._id),
            name: work.name,
            description: work.description ?? null,
            workLocation: work.workLocation,
            precedence: work.precedence,
            status: work.status,
            createdAt: work.createdAt,
            updatedAt: work.updatedAt
        };
    } catch (err) {
        throw err;
    }
};

// Whether this vendor may create/update/move/status/delete (the routes
// enforce it; this only lets the UI hide those actions). Read access is
// already granted here.
const canWrite = (req) => {
    try {
        return !!(req.websiteMasterData?.[FEATURE_FLAG] && req.companyMasterData?.[FEATURE_FLAG]);
    } catch (err) {
        throw err;
    }
};

const getWorks = async (req, res) => {
    try {
        const result = await workMasterService.fetchWorks(req.vendorId, req.companyMasterData, req.query);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        const { works, pagination, usage } = result.meta;
        return common.sendSuccess(res, result.statusCode, result.message, {
            works: works.map(formatWork),
            pagination,
            usage,
            canWrite: canWrite(req)
        });
    } catch (error) {
        logger.logException('workMasterController: getWorks - Exception while fetching works', { error });
    }
};

const getWorkUsage = async (req, res) => {
    try {
        const result = await workMasterService.fetchUsage(req.vendorId, req.companyMasterData);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, result.meta.usage);
    } catch (error) {
        logger.logException('workMasterController: getWorkUsage - Exception while fetching usage', { error });
    }
};

const getWorkById = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, 'Invalid work id.');
        }
        const result = await workMasterService.fetchWorkById(req.vendorId, id);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, formatWork(result.meta.work));
    } catch (error) {
        logger.logException('workMasterController: getWorkById - Exception while fetching work', { error });
    }
};

const getWorkUsers = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, 'Invalid work id.');
        }
        const result = await workMasterService.fetchWorkUsers(req.vendorId, id);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, result.meta);
    } catch (error) {
        logger.logException('workMasterController: getWorkUsers - Exception while fetching work users', { error });
    }
};

const createWork = async (req, res) => {
    try {
        const result = await workMasterService.createWork(req.vendorId, req.companyMasterData, req.body, req.user._id);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, formatWork(result.meta.work));
    } catch (error) {
        logger.logException('workMasterController: createWork - Exception while creating work', { error });
    }
};

const updateWork = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, 'Invalid work id.');
        }
        const result = await workMasterService.updateWork(req.vendorId, id, req.body, req.user._id);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, formatWork(result.meta.work));
    } catch (error) {
        logger.logException('workMasterController: updateWork - Exception while updating work', { error });
    }
};

const moveWork = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, 'Invalid work id.');
        }
        const result = await workMasterService.moveWork(req.vendorId, id, req.body.direction, req.user._id);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, result.meta);
    } catch (error) {
        logger.logException('workMasterController: moveWork - Exception while moving work', { error });
    }
};

// Factory for activate ('A') / deactivate ('I').
const changeStatus = (status) => async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, 'Invalid work id.');
        }
        const result = await workMasterService.changeWorkStatus(req.vendorId, id, status, req.user._id);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, result.meta);
    } catch (error) {
        logger.logException(`workMasterController: changeStatus(${status}) - Exception while changing work status`, { error });
    }
};

const deleteWork = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, 'Invalid work id.');
        }
        const result = await workMasterService.deleteWork(req.vendorId, id, req.user._id);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, result.meta);
    } catch (error) {
        logger.logException('workMasterController: deleteWork - Exception while deleting work', { error });
    }
};

export default {
    getWorks,
    getWorkUsage,
    getWorkById,
    getWorkUsers,
    createWork,
    updateWork,
    moveWork,
    activateWork: changeStatus('A'),
    deactivateWork: changeStatus('I'),
    deleteWork
};
