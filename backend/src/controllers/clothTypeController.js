import clothTypeService from '../services/clothTypeService.js';
import typeWithSubTypesService from '../services/typeWithSubTypesService.js';
import clothSubTypeService from '../services/clothSubTypeService.js';
import userAccessService from '../services/userAccessService.js';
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

const MODULE = 'TYPES_OF_CLOTHES';
const SUB_TYPE_PERMISSIONS = ['create', 'edit', 'delete', 'reorder'];

// Whether this vendor may write sub types, and which sub type operations this
// user may do - for a type form that also carries sub types.
const buildSubTypeAccess = async (req) => {
    try {
        const permissions = await userAccessService.getRequestPermissions(req);
        const can = {};
        SUB_TYPE_PERMISSIONS.forEach((permission) => {
            can[permission] = userAccessService.hasPermission(permissions, MODULE, permission);
        });
        return { canWrite: buildAccess(req).subTypes.canWrite, can };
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
            // null = no price set (its sub types carry the prices).
            price: type.price ?? null,
            // Works this cloth never goes through.
            skippedWorkIds: (type.skippedWorkIds || []).map((workId) => common.encodeId(workId)),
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

// Encoded skipped work ids -> raw ids. undefined stays undefined (left as it
// is); null when any id cannot be decoded.
const decodeSkippedWorks = (encodedIds) => {
    try {
        if (encodedIds === undefined) return undefined;
        const ids = [];
        for (const encoded of encodedIds) {
            const workId = common.tryDecodeId(encoded);
            if (!workId) return null;
            ids.push(workId);
        }
        return ids;
    } catch (err) {
        throw err;
    }
};

const INVALID_SKIPPED_WORK = 'A work picked as "not needed" is invalid. Reload the page and pick again.';

const getTypes = async (req, res) => {
    try {
        const access = buildAccess(req);
        const result = await clothTypeService.fetchClothTypes(req.vendorId, req.companyMasterData, req.query, access.subTypes.visible);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        const { types, pagination, usage } = result.meta;
        // The per-type sub type limit, for the type form's sub type list.
        access.subTypes.limit = access.subTypes.visible ? clothSubTypeService.resolveLimit(req.companyMasterData) : null;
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

// The vendor's works for the "works not needed" choice on the type form.
const getWorkOptions = async (req, res) => {
    try {
        const result = await clothTypeService.fetchWorkOptions(req.vendorId);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, {
            works: result.meta.works.map((work) => ({ _id: common.encodeId(work._id), name: work.name, status: work.status }))
        });
    } catch (error) {
        logger.logException('clothTypeController: getWorkOptions - Exception while fetching work options', { error });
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
        const skippedWorkIds = decodeSkippedWorks(req.body.skippedWorkIds);
        if (skippedWorkIds === null) {
            return common.sendError(res, 400, INVALID_SKIPPED_WORK);
        }
        const subAccess = req.body.subTypes?.length ? await buildSubTypeAccess(req) : null;
        const result = await typeWithSubTypesService.createTypeWithSubTypes(
            req.vendorId, req.companyMasterData, { ...req.body, skippedWorkIds }, req.user._id, subAccess
        );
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
        const skippedWorkIds = decodeSkippedWorks(req.body.skippedWorkIds);
        if (skippedWorkIds === null) {
            return common.sendError(res, 400, INVALID_SKIPPED_WORK);
        }
        let body = { ...req.body, skippedWorkIds };
        let subAccess = null;
        if (Array.isArray(req.body.subTypes)) {
            const subTypes = [];
            for (const entry of req.body.subTypes) {
                const subTypeId = entry.id ? common.tryDecodeId(entry.id) : null;
                if (entry.id && !subTypeId) {
                    return common.sendError(res, 400, `Sub type "${entry.name}" has an invalid id.`);
                }
                subTypes.push(subTypeId
                    ? { id: subTypeId, name: entry.name, price: entry.price }
                    : { name: entry.name, price: entry.price });
            }
            body = { ...body, subTypes };
            subAccess = await buildSubTypeAccess(req);
        }
        const result = await typeWithSubTypesService.updateTypeWithSubTypes(req.vendorId, req.companyMasterData, id, body, req.user._id, subAccess);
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
    getWorkOptions,
    getTypeById,
    createType,
    updateType,
    moveType,
    activateType: changeStatus('A'),
    deactivateType: changeStatus('I'),
    deleteType
};
