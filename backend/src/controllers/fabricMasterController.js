import fabricMasterService from '../services/fabricMasterService.js';
import recordImagesService from '../services/common/recordImagesService.js';
import fabricStockService from '../services/fabricStockService.js';
import logger from '../utils/logger.js';
import common from '../utils/common.js';

export const FEATURE_FLAG = 'isFabricMasterFeatureOn';

// The stock part of a fabric for the browser. tracked false (Fabric Master
// off for this vendor): stock is not kept at all - shown as unlimited, and
// nothing about the saved stock is sent (it comes back when switched on).
// offeredSizes: the vendor's roll sizes now - a size no longer among them is
// marked isOffered: false ("no longer offered").
export const formatStock = (fabric, { tracked, offeredSizes, lowStockThreshold }) => {
    try {
        if (!tracked) {
            return { stockUnlimited: true, stock: [], totalRolls: null, totalMeters: null, isLowStock: false };
        }
        return {
            stockUnlimited: false,
            stock: (fabric.stock || []).map(({ rollSize, rolls, fullRolls, meters }) => ({
                rollSize,
                rolls,
                fullRolls,
                openRolls: rolls - fullRolls,
                meters,
                isOffered: offeredSizes.has(rollSize)
            })),
            totalRolls: fabric.totalRolls ?? 0,
            totalMeters: fabric.totalMeters ?? 0,
            isLowStock: fabricStockService.isLowStock(fabric.totalMeters ?? 0, lowStockThreshold)
        };
    } catch (err) {
        throw err;
    }
};

// Raw ids never leave the server - only the encoded _id and plain fields.
const formatFabric = (fabric, stockContext) => {
    try {
        return {
            _id: common.encodeId(fabric._id),
            name: fabric.name,
            code: fabric.code,
            pricePerMeter: fabric.pricePerMeter ?? null,
            description: fabric.description ?? null,
            ...formatStock(fabric, stockContext),
            precedence: fabric.precedence,
            // In the vendor's order - the first is the main image.
            images: recordImagesService.formatImages(fabric.images),
            status: fabric.status,
            createdAt: fabric.createdAt,
            updatedAt: fabric.updatedAt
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

// What formatFabric needs to show the stock: kept only while the vendor may
// write (Fabric Master fully on).
const stockContextOf = (req) => {
    try {
        return {
            tracked: canWrite(req),
            offeredSizes: new Set(fabricMasterService.getRollSizes(req.companySettingsData)),
            lowStockThreshold: fabricStockService.resolveLowStockThreshold(req.companyMasterData)
        };
    } catch (err) {
        throw err;
    }
};

// What the service needs from the request for a create / update.
const writeContext = (req, imageOrder) => {
    try {
        return {
            files: req.files,
            imageOrder,
            companyMasterData: req.companyMasterData,
            websiteMasterData: req.websiteMasterData,
            companySettingsData: req.companySettingsData
        };
    } catch (err) {
        throw err;
    }
};

const getFabrics = async (req, res) => {
    try {
        const result = await fabricMasterService.fetchFabrics(req.vendorId, req.companyMasterData, req.query);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        const rollSizes = fabricMasterService.getRollSizes(req.companySettingsData);
        const stockContext = stockContextOf(req);
        const { fabrics, pagination, usage } = result.meta;
        return common.sendSuccess(res, result.statusCode, result.message, {
            fabrics: fabrics.map((fabric) => formatFabric(fabric, stockContext)),
            pagination,
            usage,
            canWrite: canWrite(req),
            // false = stock is not kept for this vendor (shown as unlimited).
            stockTracked: stockContext.tracked,
            lowStockThreshold: stockContext.tracked ? stockContext.lowStockThreshold : null,
            // The sizes a stock row can pick (Company Settings), smallest first.
            rollSizes,
            // { maxImages, maxSizeMB, allowedFormats } - so the form can check before uploading.
            imageRules: fabricMasterService.getImageRules(req.companyMasterData, req.websiteMasterData)
        });
    } catch (error) {
        logger.logException('fabricMasterController: getFabrics - Exception while fetching fabrics', { error });
    }
};

const getFabricUsage = async (req, res) => {
    try {
        const result = await fabricMasterService.fetchUsage(req.vendorId, req.companyMasterData);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, result.meta.usage);
    } catch (error) {
        logger.logException('fabricMasterController: getFabricUsage - Exception while fetching usage', { error });
    }
};

const getFabricById = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, 'Invalid fabric id.');
        }
        const result = await fabricMasterService.fetchFabricById(req.vendorId, id);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, formatFabric(result.meta.fabric, stockContextOf(req)));
    } catch (error) {
        logger.logException('fabricMasterController: getFabricById - Exception while fetching fabric', { error });
    }
};

const createFabric = async (req, res) => {
    try {
        const imageOrder = recordImagesService.decodeImageOrder(req.body.imageOrder);
        if (!imageOrder.valid) {
            return common.sendError(res, 400, 'Image order is invalid.');
        }
        const result = await fabricMasterService.createFabric(req.vendorId, req.body, req.user._id, writeContext(req, imageOrder.order));
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, formatFabric(result.meta.fabric, stockContextOf(req)));
    } catch (error) {
        logger.logException('fabricMasterController: createFabric - Exception while creating fabric', { error });
    }
};

const updateFabric = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, 'Invalid fabric id.');
        }
        const imageOrder = recordImagesService.decodeImageOrder(req.body.imageOrder);
        if (!imageOrder.valid) {
            return common.sendError(res, 400, 'Image order is invalid.');
        }
        const result = await fabricMasterService.updateFabric(req.vendorId, id, req.body, req.user._id, writeContext(req, imageOrder.order));
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, formatFabric(result.meta.fabric, stockContextOf(req)));
    } catch (error) {
        logger.logException('fabricMasterController: updateFabric - Exception while updating fabric', { error });
    }
};

const moveFabric = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, 'Invalid fabric id.');
        }
        const result = await fabricMasterService.moveFabric(req.vendorId, id, req.body.direction, req.user._id);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, result.meta);
    } catch (error) {
        logger.logException('fabricMasterController: moveFabric - Exception while moving fabric', { error });
    }
};

// Factory for activate ('A') / deactivate ('I').
const changeStatus = (status) => async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, 'Invalid fabric id.');
        }
        const result = await fabricMasterService.changeFabricStatus(req.vendorId, id, status, req.user._id);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, result.meta);
    } catch (error) {
        logger.logException(`fabricMasterController: changeStatus(${status}) - Exception while changing fabric status`, { error });
    }
};

const deleteFabric = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, 'Invalid fabric id.');
        }
        const result = await fabricMasterService.deleteFabric(req.vendorId, id, req.user._id);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message);
    } catch (error) {
        logger.logException('fabricMasterController: deleteFabric - Exception while deleting fabric', { error });
    }
};

export default {
    getFabrics,
    getFabricUsage,
    getFabricById,
    createFabric,
    updateFabric,
    moveFabric,
    activateFabric: changeStatus('A'),
    deactivateFabric: changeStatus('I'),
    deleteFabric
};
