import mongoose from 'mongoose';
import FabricMaster, { DEFAULT_FABRICS_ALLOWED, DEFAULT_FABRIC_IMAGES_ALLOWED } from '../models/FabricMaster.js';
import { STOCK_OPENING_ROLLS_TOTAL_MAX } from '../models/FabricStockEntry.js';
import precedenceService, { LIVE_STATUSES, settle } from './common/precedenceService.js';
import recordImagesService from './common/recordImagesService.js';
import companySettingsService from './companySettingsService.js';
import fabricStockService from './fabricStockService.js';
import common from '../utils/common.js';

// Only these fields ever leave the service.
const PROJECTION = {
    name: 1, code: 1, description: 1, pricePerMeter: 1, stock: 1, totalRolls: 1, totalMeters: 1,
    precedence: 1, images: 1, status: 1, createdAt: 1, updatedAt: 1
};

// Where this module's images go and which CompanyMaster fields limit them
// (services/common/recordImagesService.js). Both fields: null = no limit
// (utils/uploadRules.js OPEN_LIMIT_FIELDS).
export const IMAGE_CONFIG = Object.freeze({
    module: 'fabric',
    recordLabel: 'fabric',
    maxSizeField: 'sizeOfImagesAllowedInFabricMaster',
    maxCountField: 'numberOfImagesAllowedInFabricMaster',
    defaultMaxCount: DEFAULT_FABRIC_IMAGES_ALLOWED
});

const SORTS = {
    precedence: { precedence: 1, _id: 1 },
    newest: { createdAt: -1, _id: -1 },
    oldest: { createdAt: 1, _id: 1 },
    nameAsc: { nameKey: 1, _id: 1 },
    nameDesc: { nameKey: -1, _id: -1 },
    codeAsc: { codeKey: 1, _id: 1 },
    codeDesc: { codeKey: -1, _id: -1 },
    priceAsc: { pricePerMeter: 1, _id: 1 },
    priceDesc: { pricePerMeter: -1, _id: -1 },
    stockAsc: { totalMeters: 1, _id: 1 },
    stockDesc: { totalMeters: -1, _id: -1 },
    recentlyUpdated: { updatedAt: -1, _id: -1 }
};

const toNameKey = (name) => {
    try {
        return name.toLowerCase();
    } catch (err) {
        throw err;
    }
};

const escapeRegex = (text) => {
    try {
        return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    } catch (err) {
        throw err;
    }
};

// The ordered list: all of this vendor's fabrics.
const scopeOf = (vendorId) => {
    try {
        return { vendorId };
    } catch (err) {
        throw err;
    }
};

const lockOf = (vendorId) => {
    try {
        return { Model: FabricMaster, scope: scopeOf(vendorId) };
    } catch (err) {
        throw err;
    }
};

const duplicateNameMessage = (name) => {
    try {
        return `A fabric named "${name}" already exists.`;
    } catch (err) {
        throw err;
    }
};

const duplicateCodeMessage = (code) => {
    try {
        return `A fabric with the code "${code}" already exists.`;
    } catch (err) {
        throw err;
    }
};

// The 409 for a duplicate-key error from the unique indexes (a race the
// exists() checks could not see), or null for any other error.
const duplicateKeyResult = (error, name, code) => {
    try {
        if (error?.code !== 11000) return null;
        const message = error.keyPattern?.codeKey ? duplicateCodeMessage(code) : duplicateNameMessage(name);
        return common.returnResult(false, 409, message);
    } catch (err) {
        throw err;
    }
};

// Name and code must both be free among this vendor's live records
// (excludeId = the record being edited). Returns the 409 result, or null.
const findDuplicate = async (vendorId, nameKey, codeKey, name, code, excludeId = null) => {
    try {
        const others = excludeId ? { _id: { $ne: excludeId } } : {};
        const [nameTaken, codeTaken] = await Promise.all([
            FabricMaster.exists({ vendorId, nameKey, ...others }),
            FabricMaster.exists({ vendorId, codeKey, ...others })
        ]);
        if (nameTaken) return common.returnResult(false, 409, duplicateNameMessage(name));
        if (codeTaken) return common.returnResult(false, 409, duplicateCodeMessage(code));
        return null;
    } catch (err) {
        throw err;
    }
};

// CompanyMaster.numberOfFabricsAllowed: null = unlimited; a document written
// before the field existed (undefined) gets the model default.
const resolveLimit = (companyMasterData) => {
    try {
        const limit = companyMasterData?.numberOfFabricsAllowed;
        return limit === undefined ? DEFAULT_FABRICS_ALLOWED : limit;
    } catch (err) {
        throw err;
    }
};

const limitReachedResult = (limit) => {
    try {
        return common.returnResult(false, 403, `You can create at most ${limit} fabric(s). Delete one or contact support to raise the limit.`);
    } catch (err) {
        throw err;
    }
};

// The vendor's roll sizes now (CompanySettings.fabricRollSizes), smallest first.
const getRollSizes = (companySettingsData) => {
    try {
        return companySettingsService.resolveFabricRollSizes(companySettingsData);
    } catch (err) {
        throw err;
    }
};

/**
 * Checks the opening-stock rows (already validated by Joi: sizes >= 1 with
 * at most 2 decimals, whole rolls, one row per size) against the vendor's
 * roll sizes now, and the total against STOCK_OPENING_ROLLS_TOTAL_MAX.
 * Success meta: { rows } (rows with 0 rolls dropped, smallest size first).
 */
const prepareOpeningStock = (rows, rollSizes) => {
    try {
        const allowed = new Set(rollSizes);
        for (const row of rows) {
            if (!allowed.has(row.rollSize)) {
                return common.returnResult(false, 400, rollSizes.length === 0
                    ? 'Add roll sizes in Company Settings before entering fabric stock.'
                    : `${row.rollSize} m is not one of your roll sizes. Pick a size from the list (set in Company Settings).`);
            }
        }
        const counted = rows
            .filter((row) => row.rolls > 0)
            .map(({ rollSize, rolls }) => ({ rollSize, rolls }))
            .sort((a, b) => a.rollSize - b.rollSize);
        const total = counted.reduce((sum, row) => sum + row.rolls, 0);
        if (total > STOCK_OPENING_ROLLS_TOTAL_MAX) {
            return common.returnResult(false, 400, `Opening stock can have at most ${STOCK_OPENING_ROLLS_TOTAL_MAX} rolls in all. Enter the rest from Fabric Stock afterwards.`);
        }
        return common.returnResult(true, 200, 'Stock checked', { rows: counted });
    } catch (err) {
        throw err;
    }
};

// { maxImages, maxSizeMB, allowedFormats } of this vendor, for the form.
const getImageRules = (companyMasterData, websiteMasterData) => {
    try {
        return recordImagesService.getImageRules(IMAGE_CONFIG, companyMasterData, websiteMasterData);
    } catch (err) {
        throw err;
    }
};

// { used, limit, remaining } for the progress bar. limit/remaining null = unlimited.
const fetchUsage = async (vendorId, companyMasterData) => {
    try {
        const limit = resolveLimit(companyMasterData);
        const used = await precedenceService.countLive(FabricMaster, scopeOf(vendorId));
        const remaining = limit === null ? null : Math.max(limit - used, 0);
        return common.returnResult(true, 200, 'Fabric usage fetched successfully', { usage: { used, limit, remaining } });
    } catch (err) {
        throw err;
    }
};

/**
 * @param {Object} query - validated listFabricsQuerySchema
 */
const fetchFabrics = async (vendorId, companyMasterData, { page, limit, search, status, sortBy, fromDate, toDate }) => {
    try {
        const filter = {};
        if (search) {
            const pattern = escapeRegex(search);
            // nameKey is lower-cased, codeKey upper-cased - match each as stored.
            filter.$or = [
                { nameKey: { $regex: pattern.toLowerCase() } },
                { codeKey: { $regex: pattern.toUpperCase() } }
            ];
        }
        if (fromDate || toDate) {
            filter.createdAt = {};
            if (fromDate) filter.createdAt.$gte = fromDate;
            if (toDate) filter.createdAt.$lte = toDate;
        }

        // getDocuments always adds vendorId and the status rule on top of filter.
        const [listResult, usageResult] = await Promise.all([
            common.getDocuments(FabricMaster, vendorId, filter, {
                status: status === 'all' ? LIVE_STATUSES : status,
                sort: SORTS[sortBy] || SORTS.precedence,
                select: PROJECTION,
                page,
                limit
            }),
            fetchUsage(vendorId, companyMasterData)
        ]);
        if (!listResult.isSuccess) return listResult;

        const { documents, total } = listResult.meta;
        return common.returnResult(true, 200, 'Fabrics fetched successfully', {
            fabrics: documents,
            pagination: {
                total,
                page: listResult.meta.page,
                limit: listResult.meta.limit,
                totalPages: Math.max(Math.ceil(total / listResult.meta.limit), 1)
            },
            usage: usageResult.meta.usage
        });
    } catch (err) {
        throw err;
    }
};

// One live fabric of this vendor, or null.
const findLiveFabric = async (vendorId, id, projection = PROJECTION) => {
    try {
        if (!common.validateObjectId(id).valid) return null;
        return await FabricMaster.findOne({ _id: id, vendorId, status: { $in: LIVE_STATUSES } }, projection).lean();
    } catch (err) {
        throw err;
    }
};

const fetchFabricById = async (vendorId, id) => {
    try {
        const fabric = await findLiveFabric(vendorId, id);
        if (!fabric) return common.returnResult(false, 404, 'Fabric not found.');
        return common.returnResult(true, 200, 'Fabric fetched successfully', { fabric });
    } catch (err) {
        throw err;
    }
};

/**
 * New fabric at `precedence` (missing / past the end = last), with its
 * opening stock (full rolls per size - each roll is created and the
 * "Opening" history entry recorded, fabricStockService) and the images sent
 * (files + optional imageOrder). The limit, the
 * name / code checks and the numbering run under the list lock, so
 * simultaneous creates can neither pass the limit nor share a position. The
 * files are uploaded BEFORE the lock (uploads are slow); if the record is
 * then not created, they are discarded.
 */
const createFabric = async (vendorId, { name, code, pricePerMeter, description, stock: stockRows, precedence }, userId, {
    files, imageOrder, companyMasterData, websiteMasterData, companySettingsData
} = {}) => {
    try {
        const limit = resolveLimit(companyMasterData);
        const scope = scopeOf(vendorId);
        const nameKey = toNameKey(name);

        const checkedStock = prepareOpeningStock(stockRows || [], getRollSizes(companySettingsData));
        if (!checkedStock.isSuccess) return checkedStock;
        const openingRows = checkedStock.meta.rows;

        // Cheap checks first, so no file is uploaded for a create that would
        // be refused anyway (both are checked again under the lock).
        const early = await findDuplicate(vendorId, nameKey, code, name, code);
        if (early) return early;
        if (limit !== null && await precedenceService.countLive(FabricMaster, scope) >= limit) {
            return limitReachedResult(limit);
        }

        const prepared = await recordImagesService.prepareImages({
            config: IMAGE_CONFIG, vendorId, userId, currentImages: [], imageOrder, files, companyMasterData, websiteMasterData
        });
        if (!prepared.isSuccess) return prepared;
        const { assets, maxImages } = prepared.meta;

        const outcome = await settle(precedenceService.withScopeLocks(vendorId, [lockOf(vendorId)], async () => {
            try {
                const finalImages = recordImagesService.finalizeImages({ config: IMAGE_CONFIG, currentImages: [], imageOrder, assets, maxImages });
                if (!finalImages.isSuccess) return finalImages;
                const { images } = finalImages.meta;

                const duplicate = await findDuplicate(vendorId, nameKey, code, name, code);
                if (duplicate) return duplicate;

                const used = await precedenceService.countLive(FabricMaster, scope);
                if (limit !== null && used >= limit) return limitReachedResult(limit);

                // The rolls + "Opening" entry first, under the id the fabric
                // will get - removed again if the fabric is not saved.
                const fabricId = new mongoose.Types.ObjectId();
                const opening = await fabricStockService.createOpeningStock({
                    vendorId, fabricId, fabricName: name, fabricCode: code, rows: openingRows, userId
                });
                if (!opening.isSuccess) return opening;
                const { summary, lastRollNumber } = opening.meta;
                const { stock, totalRolls, totalMeters } = summary;

                const position = precedenceService.insertPosition(precedence, used);
                await precedenceService.openGap(FabricMaster, scope, position);

                const now = new Date();
                const created = await settle(FabricMaster.create({
                    _id: fabricId,
                    vendorId,
                    name,
                    nameKey,
                    code,
                    codeKey: code,
                    pricePerMeter,
                    description,
                    stock,
                    totalRolls,
                    totalMeters,
                    lastRollNumber,
                    precedence: position,
                    images,
                    status: 'A',
                    createdBy: userId || null,
                    activeMarkedBy: userId || null,
                    activeMarkedDate: now
                }));
                if (created.error) {
                    // Undo the room made for it, and the opening stock.
                    await precedenceService.closeGap(FabricMaster, scope, position);
                    await fabricStockService.discardOpeningStock(vendorId, fabricId);
                    const duplicateResult = duplicateKeyResult(created.error, name, code);
                    if (duplicateResult) return duplicateResult;
                    throw created.error;
                }

                const { _id, status, createdAt, updatedAt } = created.value;
                return common.returnResult(true, 201, 'Fabric created successfully', {
                    fabric: {
                        _id, name, code, pricePerMeter, description, stock, totalRolls, totalMeters,
                        precedence: position, images, status, createdAt, updatedAt
                    }
                });
            } catch (err) {
                throw err;
            }
        }));

        // Not created (refused or failed): the uploaded images are not used.
        if (outcome.error || !outcome.value.isSuccess) {
            await recordImagesService.discardImages({ vendorId, assetIds: assets.map((asset) => asset._id), userId });
        }
        if (outcome.error) throw outcome.error;
        return outcome.value;
    } catch (err) {
        throw err;
    }
};

/**
 * Replaces name, code, price, description and images and, when `precedence`
 * is given, moves the record there (past the end = last; the rows in between
 * shift). Stock is never changed here - only through Fabric Stock
 * (fabricStockService), so every change is in its history. Images: the new files +
 * optional imageOrder (none = keep the current ones and add the new ones
 * after them). New files are uploaded BEFORE the lock; on success the images
 * dropped from the record are discarded, otherwise the new uploads are.
 */
const updateFabric = async (vendorId, id, { name, code, pricePerMeter, description, precedence }, userId, {
    files, imageOrder, companyMasterData, websiteMasterData
} = {}) => {
    try {
        if (!common.validateObjectId(id).valid) return common.returnResult(false, 400, 'Invalid fabric id.');
        const nameKey = toNameKey(name);

        // Checked before any file is uploaded (and again under the lock).
        const before = await findLiveFabric(vendorId, id, { _id: 1, images: 1 });
        if (!before) return common.returnResult(false, 404, 'Fabric not found.');
        const early = await findDuplicate(vendorId, nameKey, code, name, code, id);
        if (early) return early;

        const prepared = await recordImagesService.prepareImages({
            config: IMAGE_CONFIG, vendorId, userId, currentImages: before.images || [], imageOrder, files, companyMasterData, websiteMasterData
        });
        if (!prepared.isSuccess) return prepared;
        const { assets, maxImages } = prepared.meta;
        let removedAssetIds = [];

        const outcome = await settle(precedenceService.withScopeLocks(vendorId, [lockOf(vendorId)], async () => {
            try {
                const current = await findLiveFabric(vendorId, id, { _id: 1, precedence: 1, images: 1 });
                if (!current) return common.returnResult(false, 404, 'Fabric not found.');

                // Against the images as they are now (another save may have
                // changed them while the files were uploading).
                const finalImages = recordImagesService.finalizeImages({
                    config: IMAGE_CONFIG, currentImages: current.images || [], imageOrder, assets, maxImages
                });
                if (!finalImages.isSuccess) return finalImages;

                const duplicate = await findDuplicate(vendorId, nameKey, code, name, code, id);
                if (duplicate) return duplicate;

                const updated = await settle(FabricMaster.updateOne(
                    { _id: id, vendorId, status: { $in: LIVE_STATUSES } },
                    {
                        $set: {
                            name, nameKey, code, codeKey: code, pricePerMeter, description,
                            images: finalImages.meta.images, updatedBy: userId || null
                        }
                    },
                    { runValidators: true }
                ));
                if (updated.error) {
                    const duplicateResult = duplicateKeyResult(updated.error, name, code);
                    if (duplicateResult) return duplicateResult;
                    throw updated.error;
                }
                removedAssetIds = finalImages.meta.removedAssetIds;

                if (precedence !== undefined) {
                    await precedenceService.moveTo(FabricMaster, scopeOf(vendorId), current, precedence, userId);
                }

                const fabric = await findLiveFabric(vendorId, id);
                return common.returnResult(true, 200, 'Fabric updated successfully', { fabric });
            } catch (err) {
                throw err;
            }
        }));

        const saved = !outcome.error && outcome.value.isSuccess;
        await recordImagesService.discardImages({
            vendorId,
            assetIds: saved ? removedAssetIds : assets.map((asset) => asset._id),
            userId
        });
        if (outcome.error) throw outcome.error;
        return outcome.value;
    } catch (err) {
        throw err;
    }
};

// One step up / down in the vendor's order.
const moveFabric = async (vendorId, id, direction, userId) => {
    try {
        if (!common.validateObjectId(id).valid) return common.returnResult(false, 400, 'Invalid fabric id.');

        return await precedenceService.withScopeLocks(vendorId, [lockOf(vendorId)], async () => {
            try {
                const current = await findLiveFabric(vendorId, id, { _id: 1, precedence: 1 });
                if (!current) return common.returnResult(false, 404, 'Fabric not found.');

                const result = await precedenceService.moveByStep(FabricMaster, scopeOf(vendorId), current, direction, userId);
                if (!result.moved) {
                    return common.returnResult(false, 400, direction === 'up' ? 'This fabric is already first.' : 'This fabric is already last.');
                }
                return common.returnResult(true, 200, `Fabric moved ${direction}`, { precedence: result.precedence });
            } catch (err) {
                throw err;
            }
        });
    } catch (err) {
        throw err;
    }
};

// status: 'A' (activate) or 'I' (deactivate). Neither changes the live count
// or the order.
const changeFabricStatus = async (vendorId, id, status, userId) => {
    try {
        const result = status === 'A'
            ? await common.activateDocument(FabricMaster, vendorId, id, userId)
            : await common.deactivateDocument(FabricMaster, vendorId, id, userId);
        if (!result.isSuccess) return common.returnResult(false, result.statusCode, result.statusCode === 404 ? 'Fabric not found.' : result.message);

        const label = status === 'A' ? 'active' : 'inactive';
        const message = result.meta.changed ? `Fabric marked ${label}` : `Fabric is already ${label}`;
        return common.returnResult(true, 200, message, { status, changed: result.meta.changed });
    } catch (err) {
        throw err;
    }
};

// Soft delete. nameKey / codeKey are removed so the unique indexes free the
// name and code, and the records below it move up one. Its images are
// marked deleted too.
const deleteFabric = async (vendorId, id, userId) => {
    try {
        if (!common.validateObjectId(id).valid) return common.returnResult(false, 400, 'Invalid fabric id.');

        let deletedImages = [];
        const result = await precedenceService.withScopeLocks(vendorId, [lockOf(vendorId)], async () => {
            try {
                const deleted = await FabricMaster.findOneAndUpdate(
                    { _id: id, vendorId, status: { $in: LIVE_STATUSES } },
                    { $set: { status: 'D', deletedBy: userId || null, deletedAt: new Date() }, $unset: { nameKey: 1, codeKey: 1 } },
                    { projection: { _id: 1, precedence: 1, images: 1 }, lean: true }
                );
                if (!deleted) return common.returnResult(false, 404, 'Fabric not found.');

                deletedImages = deleted.images || [];
                await precedenceService.closeGap(FabricMaster, scopeOf(vendorId), deleted.precedence);
                return common.returnResult(true, 200, 'Fabric deleted successfully');
            } catch (err) {
                throw err;
            }
        });

        if (result.isSuccess) {
            await recordImagesService.discardImages({ vendorId, assetIds: deletedImages.map((image) => image.assetId), userId });
        }
        return result;
    } catch (err) {
        throw err;
    }
};

export default {
    getImageRules,
    getRollSizes,
    fetchUsage,
    fetchFabrics,
    fetchFabricById,
    createFabric,
    updateFabric,
    moveFabric,
    changeFabricStatus,
    deleteFabric
};
