import designationMasterService from '../services/designationMasterService.js';
import logger from '../utils/logger.js';
import common from '../utils/common.js';

export const FEATURE_FLAG = 'isDesignationMasterFeatureOn';

// Raw ids never leave the server - only the encoded _id and plain fields.
const formatDesignation = (designation) => {
    try {
        return {
            _id: common.encodeId(designation._id),
            name: designation.name,
            code: designation.code,
            description: designation.description ?? null,
            precedence: designation.precedence,
            status: designation.status,
            createdAt: designation.createdAt,
            updatedAt: designation.updatedAt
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

const getDesignations = async (req, res) => {
    try {
        const result = await designationMasterService.fetchDesignations(req.vendorId, req.companyMasterData, req.query);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        const { designations, pagination, usage } = result.meta;
        return common.sendSuccess(res, result.statusCode, result.message, {
            designations: designations.map(formatDesignation),
            pagination,
            usage,
            canWrite: canWrite(req)
        });
    } catch (error) {
        logger.logException('designationMasterController: getDesignations - Exception while fetching designations', { error });
    }
};

const getDesignationUsage = async (req, res) => {
    try {
        const result = await designationMasterService.fetchUsage(req.vendorId, req.companyMasterData);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, result.meta.usage);
    } catch (error) {
        logger.logException('designationMasterController: getDesignationUsage - Exception while fetching usage', { error });
    }
};

const getDesignationById = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, 'Invalid designation id.');
        }
        const result = await designationMasterService.fetchDesignationById(req.vendorId, id);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, formatDesignation(result.meta.designation));
    } catch (error) {
        logger.logException('designationMasterController: getDesignationById - Exception while fetching designation', { error });
    }
};

const getDesignationUsers = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, 'Invalid designation id.');
        }
        const result = await designationMasterService.fetchDesignationUsers(req.vendorId, id);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, result.meta);
    } catch (error) {
        logger.logException('designationMasterController: getDesignationUsers - Exception while fetching designation users', { error });
    }
};

const createDesignation = async (req, res) => {
    try {
        const result = await designationMasterService.createDesignation(req.vendorId, req.companyMasterData, req.body, req.user._id);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, formatDesignation(result.meta.designation));
    } catch (error) {
        logger.logException('designationMasterController: createDesignation - Exception while creating designation', { error });
    }
};

const updateDesignation = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, 'Invalid designation id.');
        }
        const result = await designationMasterService.updateDesignation(req.vendorId, id, req.body, req.user._id);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, formatDesignation(result.meta.designation));
    } catch (error) {
        logger.logException('designationMasterController: updateDesignation - Exception while updating designation', { error });
    }
};

const moveDesignation = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, 'Invalid designation id.');
        }
        const result = await designationMasterService.moveDesignation(req.vendorId, id, req.body.direction, req.user._id);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, result.meta);
    } catch (error) {
        logger.logException('designationMasterController: moveDesignation - Exception while moving designation', { error });
    }
};

// Factory for activate ('A') / deactivate ('I').
const changeStatus = (status) => async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, 'Invalid designation id.');
        }
        const result = await designationMasterService.changeDesignationStatus(req.vendorId, id, status, req.user._id);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, result.meta);
    } catch (error) {
        logger.logException(`designationMasterController: changeStatus(${status}) - Exception while changing designation status`, { error });
    }
};

const deleteDesignation = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, 'Invalid designation id.');
        }
        const result = await designationMasterService.deleteDesignation(req.vendorId, id, req.user._id);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, result.meta);
    } catch (error) {
        logger.logException('designationMasterController: deleteDesignation - Exception while deleting designation', { error });
    }
};

export default {
    getDesignations,
    getDesignationUsage,
    getDesignationById,
    getDesignationUsers,
    createDesignation,
    updateDesignation,
    moveDesignation,
    activateDesignation: changeStatus('A'),
    deactivateDesignation: changeStatus('I'),
    deleteDesignation
};
