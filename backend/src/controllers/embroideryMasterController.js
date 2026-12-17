import embroideryMasterService from '../services/embroideryMasterService.js';
import recordImagesService from '../services/common/recordImagesService.js';
import logger from '../utils/logger.js';
import common from '../utils/common.js';

export const FEATURE_FLAG = 'isEmbroideryMasterFeatureOn';

// Raw ids never leave the server - only the encoded _id and plain fields.
const formatEmbroidery = (embroidery) => {
    try {
        return {
            _id: common.encodeId(embroidery._id),
            name: embroidery.name,
            // 'HAND' | 'MACHINE'; null = saved before types existed.
            embroideryType: embroidery.embroideryType ?? null,
            code: embroidery.code,
            price: embroidery.price ?? null,
            description: embroidery.description ?? null,
            precedence: embroidery.precedence,
            // In the vendor's order - the first is the main image.
            images: recordImagesService.formatImages(embroidery.images),
            status: embroidery.status,
            createdAt: embroidery.createdAt,
            updatedAt: embroidery.updatedAt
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

const getEmbroideries = async (req, res) => {
    try {
        const result = await embroideryMasterService.fetchEmbroideries(req.vendorId, req.companyMasterData, req.query);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        const { embroideries, pagination, usage } = result.meta;
        return common.sendSuccess(res, result.statusCode, result.message, {
            embroideries: embroideries.map(formatEmbroidery),
            pagination,
            usage,
            canWrite: canWrite(req),
            // { maxImages, maxSizeMB, allowedFormats } - so the form can check before uploading.
            imageRules: embroideryMasterService.getImageRules(req.companyMasterData, req.websiteMasterData)
        });
    } catch (error) {
        logger.logException('embroideryMasterController: getEmbroideries - Exception while fetching embroidery', { error });
    }
};

const getEmbroideryUsage = async (req, res) => {
    try {
        const result = await embroideryMasterService.fetchUsage(req.vendorId, req.companyMasterData);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, result.meta.usage);
    } catch (error) {
        logger.logException('embroideryMasterController: getEmbroideryUsage - Exception while fetching usage', { error });
    }
};

const getEmbroideryById = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, 'Invalid embroidery id.');
        }
        const result = await embroideryMasterService.fetchEmbroideryById(req.vendorId, id);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, formatEmbroidery(result.meta.embroidery));
    } catch (error) {
        logger.logException('embroideryMasterController: getEmbroideryById - Exception while fetching embroidery', { error });
    }
};

const createEmbroidery = async (req, res) => {
    try {
        const imageOrder = recordImagesService.decodeImageOrder(req.body.imageOrder);
        if (!imageOrder.valid) {
            return common.sendError(res, 400, 'Image order is invalid.');
        }
        const result = await embroideryMasterService.createEmbroidery(req.vendorId, req.companyMasterData, req.body, req.user._id, {
            files: req.files,
            imageOrder: imageOrder.order,
            websiteMasterData: req.websiteMasterData
        });
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, formatEmbroidery(result.meta.embroidery));
    } catch (error) {
        logger.logException('embroideryMasterController: createEmbroidery - Exception while creating embroidery', { error });
    }
};

const updateEmbroidery = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, 'Invalid embroidery id.');
        }
        const imageOrder = recordImagesService.decodeImageOrder(req.body.imageOrder);
        if (!imageOrder.valid) {
            return common.sendError(res, 400, 'Image order is invalid.');
        }
        const result = await embroideryMasterService.updateEmbroidery(req.vendorId, id, req.body, req.user._id, {
            files: req.files,
            imageOrder: imageOrder.order,
            companyMasterData: req.companyMasterData,
            websiteMasterData: req.websiteMasterData
        });
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, formatEmbroidery(result.meta.embroidery));
    } catch (error) {
        logger.logException('embroideryMasterController: updateEmbroidery - Exception while updating embroidery', { error });
    }
};

const moveEmbroidery = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, 'Invalid embroidery id.');
        }
        const result = await embroideryMasterService.moveEmbroidery(req.vendorId, id, req.body.direction, req.user._id);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, result.meta);
    } catch (error) {
        logger.logException('embroideryMasterController: moveEmbroidery - Exception while moving embroidery', { error });
    }
};

// Factory for activate ('A') / deactivate ('I').
const changeStatus = (status) => async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, 'Invalid embroidery id.');
        }
        const result = await embroideryMasterService.changeEmbroideryStatus(req.vendorId, id, status, req.user._id);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, result.meta);
    } catch (error) {
        logger.logException(`embroideryMasterController: changeStatus(${status}) - Exception while changing embroidery status`, { error });
    }
};

const deleteEmbroidery = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, 'Invalid embroidery id.');
        }
        const result = await embroideryMasterService.deleteEmbroidery(req.vendorId, id, req.user._id);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message);
    } catch (error) {
        logger.logException('embroideryMasterController: deleteEmbroidery - Exception while deleting embroidery', { error });
    }
};

export default {
    getEmbroideries,
    getEmbroideryUsage,
    getEmbroideryById,
    createEmbroidery,
    updateEmbroidery,
    moveEmbroidery,
    activateEmbroidery: changeStatus('A'),
    deactivateEmbroidery: changeStatus('I'),
    deleteEmbroidery
};
