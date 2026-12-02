import clothTypeService from '../services/clothTypeService.js';
import logger from '../utils/logger.js';
import common from '../utils/common.js';

export const TYPES_FLAG = 'isTypesOfClothesFeatureOn';
export const SUB_TYPES_FLAG = 'isSubTypesOfClothesFeatureOn';

/**
 * What this vendor may do in Types of Clothes (the routes enforce it; this
 * only lets the UI hide what is not allowed). Read access to types is already
 * granted when this runs.
 *   canWrite          - types: both masters' main switch on
 *   subTypes.visible  - WebsiteMaster main + sub switch on (sub types readable)
 *   subTypes.canWrite - all of the above + this vendor's sub switch on
 */
export const buildAccess = (req) => {
    try {
        const website = req.websiteMasterData || {};
        const company = req.companyMasterData || {};
        const canWrite = !!(website[TYPES_FLAG] && company[TYPES_FLAG]);
        const subTypesVisible = !!(website[TYPES_FLAG] && website[SUB_TYPES_FLAG]);
        return {
            canWrite,
            subTypes: { visible: subTypesVisible, canWrite: canWrite && subTypesVisible && !!company[SUB_TYPES_FLAG] }
        };
    } catch (err) {
        throw err;
    }
};

// Raw ids never leave the server.
const formatType = (type) => {
    try {
        const formatted = {
            _id: common.encodeId(type._id),
            name: type.name,
            precedence: type.precedence,
            status: type.status,
            createdAt: type.createdAt,
            updatedAt: type.updatedAt
        };
        if (type.subTypeCount !== undefined) formatted.subTypeCount = type.subTypeCount;
        return formatted;
    } catch (err) {
        throw err;
    }
};

const getTypes = async (req, res) => {
    try {
        const access = buildAccess(req);
        const result = await clothTypeService.fetchClothTypes(req.vendorId, req.companyMasterData, req.query, access.subTypes.visible);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        const { types, pagination, usage } = result.meta;
        return common.sendSuccess(res, result.statusCode, result.message, {
            types: types.map(formatType),
            pagination,
            usage,
            ...access
        });
    } catch (error) {
        logger.logException('clothTypeController: getTypes - Exception while fetching types of clothes', { error });
    }
};

const getTypeUsage = async (req, res) => {
    try {
        const result = await clothTypeService.fetchUsage(req.vendorId, req.companyMasterData);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, result.meta.usage);
    } catch (error) {
        logger.logException('clothTypeController: getTypeUsage - Exception while fetching type usage', { error });
    }
};

const getTypeById = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, 'Invalid type id.');
        }
        const result = await clothTypeService.fetchClothTypeById(req.vendorId, id);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, formatType(result.meta.type));
    } catch (error) {
        logger.logException('clothTypeController: getTypeById - Exception while fetching type', { error });
    }
};

const createType = async (req, res) => {
    try {
        const result = await clothTypeService.createClothType(req.vendorId, req.companyMasterData, req.body, req.user._id);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, formatType(result.meta.type));
    } catch (error) {
        logger.logException('clothTypeController: createType - Exception while creating type', { error });
    }
};

const updateType = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, 'Invalid type id.');
        }
        const result = await clothTypeService.updateClothType(req.vendorId, id, req.body, req.user._id);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, formatType(result.meta.type));
    } catch (error) {
        logger.logException('clothTypeController: updateType - Exception while updating type', { error });
    }
};

const moveType = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, 'Invalid type id.');
        }
        const result = await clothTypeService.moveClothType(req.vendorId, id, req.body.direction, req.user._id);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, result.meta);
    } catch (error) {
        logger.logException('clothTypeController: moveType - Exception while moving type', { error });
    }
};

// Factory for activate ('A') / deactivate ('I').
const changeStatus = (status) => async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, 'Invalid type id.');
        }
        const result = status === 'A'
            ? await clothTypeService.activateClothType(req.vendorId, id, req.user._id)
            : await clothTypeService.deactivateClothType(req.vendorId, id, req.user._id);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, result.meta);
    } catch (error) {
        logger.logException(`clothTypeController: changeStatus(${status}) - Exception while changing type status`, { error });
    }
};

const deleteType = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, 'Invalid type id.');
        }
        const result = await clothTypeService.deleteClothType(req.vendorId, id, req.user._id);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, result.meta);
    } catch (error) {
        logger.logException('clothTypeController: deleteType - Exception while deleting type', { error });
    }
};

export default {
    getTypes,
    getTypeUsage,
    getTypeById,
    createType,
    updateType,
    moveType,
    activateType: changeStatus('A'),
    deactivateType: changeStatus('I'),
    deleteType
};
