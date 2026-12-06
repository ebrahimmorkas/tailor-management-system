import clothSubTypeService from '../services/clothSubTypeService.js';
import { buildAccess } from './clothTypeController.js';
import logger from '../utils/logger.js';
import common from '../utils/common.js';

// Raw ids never leave the server.
const formatSubType = (subType) => {
    try {
        return {
            _id: common.encodeId(subType._id),
            typeId: common.encodeId(subType.clothTypeId),
            name: subType.name,
            price: subType.price ?? null,
            precedence: subType.precedence,
            status: subType.status,
            createdAt: subType.createdAt,
            updatedAt: subType.updatedAt
        };
    } catch (err) {
        throw err;
    }
};

const getSubTypes = async (req, res) => {
    try {
        const typeId = common.tryDecodeId(req.query.typeId);
        if (!typeId) {
            return common.sendError(res, 400, 'Invalid type id.');
        }
        const result = await clothSubTypeService.fetchClothSubTypes(req.vendorId, req.companyMasterData, { ...req.query, typeId });
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        const { type, subTypes, pagination, usage } = result.meta;
        return common.sendSuccess(res, result.statusCode, result.message, {
            type: { _id: common.encodeId(type._id), name: type.name, status: type.status },
            subTypes: subTypes.map(formatSubType),
            pagination,
            usage,
            canWrite: buildAccess(req).subTypes.canWrite
        });
    } catch (error) {
        logger.logException('clothSubTypeController: getSubTypes - Exception while fetching sub types', { error });
    }
};

const getSubTypeUsage = async (req, res) => {
    try {
        const typeId = common.tryDecodeId(req.query.typeId);
        if (!typeId) {
            return common.sendError(res, 400, 'Invalid type id.');
        }
        const result = await clothSubTypeService.fetchUsage(req.vendorId, req.companyMasterData, typeId);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, result.meta.usage);
    } catch (error) {
        logger.logException('clothSubTypeController: getSubTypeUsage - Exception while fetching sub type usage', { error });
    }
};

const getSubTypeById = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, 'Invalid sub type id.');
        }
        const result = await clothSubTypeService.fetchClothSubTypeById(req.vendorId, id);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, formatSubType(result.meta.subType));
    } catch (error) {
        logger.logException('clothSubTypeController: getSubTypeById - Exception while fetching sub type', { error });
    }
};

const createSubType = async (req, res) => {
    try {
        const typeId = common.tryDecodeId(req.body.typeId);
        if (!typeId) {
            return common.sendError(res, 400, 'Invalid type id.');
        }
        const result = await clothSubTypeService.createClothSubType(req.vendorId, req.companyMasterData, { ...req.body, typeId }, req.user._id);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, formatSubType(result.meta.subType));
    } catch (error) {
        logger.logException('clothSubTypeController: createSubType - Exception while creating sub type', { error });
    }
};

const updateSubType = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, 'Invalid sub type id.');
        }
        // typeId is optional here (only when moving to another type).
        const typeId = req.body.typeId ? common.tryDecodeId(req.body.typeId) : undefined;
        if (req.body.typeId && !typeId) {
            return common.sendError(res, 400, 'Invalid type id.');
        }
        const result = await clothSubTypeService.updateClothSubType(req.vendorId, req.companyMasterData, id, { ...req.body, typeId }, req.user._id);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, formatSubType(result.meta.subType));
    } catch (error) {
        logger.logException('clothSubTypeController: updateSubType - Exception while updating sub type', { error });
    }
};

const moveSubType = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, 'Invalid sub type id.');
        }
        const result = await clothSubTypeService.moveClothSubType(req.vendorId, id, req.body.direction, req.user._id);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, result.meta);
    } catch (error) {
        logger.logException('clothSubTypeController: moveSubType - Exception while moving sub type', { error });
    }
};

// Factory for activate ('A') / deactivate ('I').
const changeStatus = (status) => async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, 'Invalid sub type id.');
        }
        const result = status === 'A'
            ? await clothSubTypeService.activateClothSubType(req.vendorId, id, req.user._id)
            : await clothSubTypeService.deactivateClothSubType(req.vendorId, id, req.user._id);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, result.meta);
    } catch (error) {
        logger.logException(`clothSubTypeController: changeStatus(${status}) - Exception while changing sub type status`, { error });
    }
};

const deleteSubType = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, 'Invalid sub type id.');
        }
        const result = await clothSubTypeService.deleteClothSubType(req.vendorId, id, req.user._id);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message);
    } catch (error) {
        logger.logException('clothSubTypeController: deleteSubType - Exception while deleting sub type', { error });
    }
};

export default {
    getSubTypes,
    getSubTypeUsage,
    getSubTypeById,
    createSubType,
    updateSubType,
    moveSubType,
    activateSubType: changeStatus('A'),
    deactivateSubType: changeStatus('I'),
    deleteSubType
};
