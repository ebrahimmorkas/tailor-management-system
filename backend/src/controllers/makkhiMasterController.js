import makkhiMasterService from '../services/makkhiMasterService.js';
import recordImagesService from '../services/common/recordImagesService.js';
import logger from '../utils/logger.js';
import common from '../utils/common.js';

export const FEATURE_FLAG = 'isMakkhiMasterFeatureOn';

// Raw ids never leave the server - only the encoded _id and plain fields.
const formatMakkhi = (makkhi) => {
    try {
        return {
            _id: common.encodeId(makkhi._id),
            name: makkhi.name,
            code: makkhi.code,
            price: makkhi.price ?? null,
            description: makkhi.description ?? null,
            precedence: makkhi.precedence,
            // In the vendor's order - the first is the main image.
            images: recordImagesService.formatImages(makkhi.images),
            status: makkhi.status,
            createdAt: makkhi.createdAt,
            updatedAt: makkhi.updatedAt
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

const getMakkhis = async (req, res) => {
    try {
        const result = await makkhiMasterService.fetchMakkhis(req.vendorId, req.companyMasterData, req.query);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        const { makkhis, pagination, usage } = result.meta;
        return common.sendSuccess(res, result.statusCode, result.message, {
            makkhis: makkhis.map(formatMakkhi),
            pagination,
            usage,
            canWrite: canWrite(req),
            // { maxImages, maxSizeMB, allowedFormats } - so the form can check before uploading.
            imageRules: makkhiMasterService.getImageRules(req.companyMasterData, req.websiteMasterData)
        });
    } catch (error) {
        logger.logException('makkhiMasterController: getMakkhis - Exception while fetching makkhi', { error });
    }
};

const getMakkhiUsage = async (req, res) => {
    try {
        const result = await makkhiMasterService.fetchUsage(req.vendorId, req.companyMasterData);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, result.meta.usage);
    } catch (error) {
        logger.logException('makkhiMasterController: getMakkhiUsage - Exception while fetching usage', { error });
    }
};

const getMakkhiById = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, 'Invalid makkhi id.');
        }
        const result = await makkhiMasterService.fetchMakkhiById(req.vendorId, id);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, formatMakkhi(result.meta.makkhi));
    } catch (error) {
        logger.logException('makkhiMasterController: getMakkhiById - Exception while fetching makkhi', { error });
    }
};

const createMakkhi = async (req, res) => {
    try {
        const imageOrder = recordImagesService.decodeImageOrder(req.body.imageOrder);
        if (!imageOrder.valid) {
            return common.sendError(res, 400, 'Image order is invalid.');
        }
        const result = await makkhiMasterService.createMakkhi(req.vendorId, req.companyMasterData, req.body, req.user._id, {
            files: req.files,
            imageOrder: imageOrder.order,
            websiteMasterData: req.websiteMasterData
        });
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, formatMakkhi(result.meta.makkhi));
    } catch (error) {
        logger.logException('makkhiMasterController: createMakkhi - Exception while creating makkhi', { error });
    }
};

const updateMakkhi = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, 'Invalid makkhi id.');
        }
        const imageOrder = recordImagesService.decodeImageOrder(req.body.imageOrder);
        if (!imageOrder.valid) {
            return common.sendError(res, 400, 'Image order is invalid.');
        }
        const result = await makkhiMasterService.updateMakkhi(req.vendorId, id, req.body, req.user._id, {
            files: req.files,
            imageOrder: imageOrder.order,
            companyMasterData: req.companyMasterData,
            websiteMasterData: req.websiteMasterData
        });
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, formatMakkhi(result.meta.makkhi));
    } catch (error) {
        logger.logException('makkhiMasterController: updateMakkhi - Exception while updating makkhi', { error });
    }
};

const moveMakkhi = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, 'Invalid makkhi id.');
        }
        const result = await makkhiMasterService.moveMakkhi(req.vendorId, id, req.body.direction, req.user._id);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, result.meta);
    } catch (error) {
        logger.logException('makkhiMasterController: moveMakkhi - Exception while moving makkhi', { error });
    }
};

// Factory for activate ('A') / deactivate ('I').
const changeStatus = (status) => async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, 'Invalid makkhi id.');
        }
        const result = await makkhiMasterService.changeMakkhiStatus(req.vendorId, id, status, req.user._id);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, result.meta);
    } catch (error) {
        logger.logException(`makkhiMasterController: changeStatus(${status}) - Exception while changing makkhi status`, { error });
    }
};

const deleteMakkhi = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, 'Invalid makkhi id.');
        }
        const result = await makkhiMasterService.deleteMakkhi(req.vendorId, id, req.user._id);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message);
    } catch (error) {
        logger.logException('makkhiMasterController: deleteMakkhi - Exception while deleting makkhi', { error });
    }
};

export default {
    getMakkhis,
    getMakkhiUsage,
    getMakkhiById,
    createMakkhi,
    updateMakkhi,
    moveMakkhi,
    activateMakkhi: changeStatus('A'),
    deactivateMakkhi: changeStatus('I'),
    deleteMakkhi
};
