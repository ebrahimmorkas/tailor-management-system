import mongoose from 'mongoose';
import mediaUploadService from '../mediaUploadService.js';
import { settle } from './precedenceService.js';
import { RECORD_IMAGES_HARD_MAX } from '../../models/common/recordImages.js';
import { getAllowedFormats, getMaxSizeMB, getMaxCount } from '../../utils/uploadRules.js';
import { STORAGE_AREAS } from '../../constants/storageConstants.js';
import common from '../../utils/common.js';
import logger from '../../utils/logger.js';

/*
|--------------------------------------------------------------------------
| IMAGES OF A MASTER RECORD (Embroidery, Makkhi, ...)
|--------------------------------------------------------------------------
| A record keeps an ordered list of images (models/common/recordImages.js);
| the first is its main image. They are sent WITH the record's form: the new
| files in the "images" field (req.files) and, optionally, imageOrder - the
| final list in order, each entry either an existing image's id or
| "new:<n>" (the n-th file sent, from 0). Images of the record left out of
| imageOrder are removed. No imageOrder = keep the current images and add the
| new files after them.
|
| A module's service:
|   1. prepareImages(...)  - checks the plan against the record as it is now
|                            and uploads the new files. OUTSIDE the list lock:
|                            uploads are slow and the lock is short-lived.
|   2. finalizeImages(...) - INSIDE the lock, against the record re-read
|                            there: the final images array to save.
|   3. discardImages(...)  - afterwards: the removed images on success, or the
|                            just-uploaded ones when the save did not happen.
| Discarding only marks the StorageAsset 'D' (mediaUploadService).
|
| config (one per module):
|   { module: 'embroidery', recordLabel: 'embroidery',
|     maxSizeField: 'imageSizeAllowedInEmbroidery',
|     maxCountField: 'numberOfImagesAllowedInEmbroidery', defaultMaxCount: 5 }
*/

export const NEW_IMAGE_TOKEN_PATTERN = /^new:(\d{1,2})$/;

// This vendor's image limits for the module - also sent to the browser so
// the form can check before uploading.
const getImageRules = (config, companyMasterData, websiteMasterData) => {
    try {
        return {
            maxImages: getMaxCount(companyMasterData, config.maxCountField, config.defaultMaxCount, RECORD_IMAGES_HARD_MAX),
            maxSizeMB: getMaxSizeMB(companyMasterData, config.maxSizeField, STORAGE_AREAS.IMAGE),
            allowedFormats: getAllowedFormats(STORAGE_AREAS.IMAGE, websiteMasterData)
        };
    } catch (err) {
        throw err;
    }
};

// imageOrder from the browser (validated strings) -> [{ assetId } | { newIndex }].
// Returns { valid: false } when an id cannot be decoded; order undefined
// when none was sent.
const decodeImageOrder = (tokens) => {
    try {
        if (tokens === undefined) return { valid: true, order: undefined };
        const order = [];
        for (const token of tokens) {
            const match = NEW_IMAGE_TOKEN_PATTERN.exec(token);
            if (match) {
                order.push({ newIndex: Number(match[1]) });
                continue;
            }
            const assetId = common.tryDecodeId(token);
            if (!assetId || !mongoose.isValidObjectId(assetId)) return { valid: false };
            order.push({ assetId });
        }
        return { valid: true, order };
    } catch (err) {
        throw err;
    }
};

// The final list as slots ([{ assetId } | { newIndex }]) and the current
// images it drops. Every new file must appear exactly once; every existing
// entry must be one of the record's images. Success meta: { slots, removedAssetIds }.
const planImages = ({ currentImages, imageOrder, newFileCount, maxImages, recordLabel }) => {
    try {
        const currentIds = currentImages.map((image) => String(image.assetId));
        let slots;

        if (imageOrder === undefined) {
            slots = [
                ...currentIds.map((assetId) => ({ assetId })),
                ...Array.from({ length: newFileCount }, (unused, newIndex) => ({ newIndex }))
            ];
        } else {
            const usedNew = new Set();
            const usedExisting = new Set();
            for (const slot of imageOrder) {
                if (slot.newIndex !== undefined) {
                    if (slot.newIndex >= newFileCount || usedNew.has(slot.newIndex)) {
                        return common.returnResult(false, 400, 'The image order does not match the images sent. Please try again.');
                    }
                    usedNew.add(slot.newIndex);
                } else {
                    const assetId = String(slot.assetId);
                    if (!currentIds.includes(assetId) || usedExisting.has(assetId)) {
                        return common.returnResult(false, 409, `The ${recordLabel}'s images were changed meanwhile. Please reload and try again.`);
                    }
                    usedExisting.add(assetId);
                }
            }
            if (usedNew.size !== newFileCount) {
                return common.returnResult(false, 400, 'The image order does not match the images sent. Please try again.');
            }
            slots = imageOrder.map((slot) => (slot.newIndex !== undefined ? { newIndex: slot.newIndex } : { assetId: String(slot.assetId) }));
        }

        if (slots.length > maxImages) {
            return common.returnResult(false, 400, maxImages === 0
                ? `Images are not available for ${recordLabel} on your account.`
                : `You can add at most ${maxImages} image(s) to one ${recordLabel}.`);
        }

        const keptIds = new Set(slots.filter((slot) => slot.assetId).map((slot) => slot.assetId));
        const removedAssetIds = currentIds.filter((assetId) => !keptIds.has(assetId));
        return common.returnResult(true, 200, 'Images planned', { slots, removedAssetIds });
    } catch (err) {
        throw err;
    }
};

// Marks images deleted. Clean-up only: a failure is logged, never returned,
// because the record itself is already right.
const discardImages = async ({ vendorId, assetIds, userId }) => {
    try {
        if (!assetIds || assetIds.length === 0) return;
        const outcome = await settle(mediaUploadService.deleteManyMedia({ area: STORAGE_AREAS.IMAGE, vendorId, assetIds, userId }));
        if (outcome.error) {
            logger.logWarning('recordImagesService: could not mark images deleted', { error: outcome.error, vendorId, count: assetIds.length });
        }
    } catch (err) {
        throw err;
    }
};

// Uploads the files one by one (one image in memory at a time). If one
// fails, the ones already uploaded are discarded. Success meta: { assets }.
const uploadImages = async ({ config, vendorId, files, userId, companyMasterData, websiteMasterData }) => {
    try {
        const assets = [];
        for (const file of files) {
            const outcome = await settle(mediaUploadService.uploadMedia({
                area: STORAGE_AREAS.IMAGE,
                vendorId,
                module: config.module,
                file,
                userId,
                maxSizeField: config.maxSizeField,
                companyMasterData,
                websiteMasterData
            }));
            if (outcome.error || !outcome.value.isSuccess) {
                await discardImages({ vendorId, assetIds: assets.map((asset) => asset._id), userId });
                if (outcome.error) throw outcome.error;
                const result = outcome.value;
                // Say which file, when there are several.
                const prefix = files.length > 1 && file.originalname ? `"${String(file.originalname).slice(0, 80)}": ` : '';
                return common.returnResult(false, result.statusCode, `${prefix}${result.message}`);
            }
            assets.push(outcome.value.meta.asset);
        }
        return common.returnResult(true, 200, 'Images uploaded', { assets });
    } catch (err) {
        throw err;
    }
};

/**
 * Step 1 (outside the lock): checks imageOrder against the record's current
 * images and the vendor's limit, then uploads the new files.
 * Success meta: { assets, maxImages } - assets in the order the files came.
 */
const prepareImages = async ({ config, vendorId, userId, currentImages, imageOrder, files, companyMasterData, websiteMasterData }) => {
    try {
        const newFiles = files || [];
        const { maxImages } = getImageRules(config, companyMasterData, websiteMasterData);
        const plan = planImages({ currentImages, imageOrder, newFileCount: newFiles.length, maxImages, recordLabel: config.recordLabel });
        if (!plan.isSuccess) return plan;

        if (newFiles.length === 0) {
            return common.returnResult(true, 200, 'No new images', { assets: [], maxImages });
        }
        const uploaded = await uploadImages({ config, vendorId, files: newFiles, userId, companyMasterData, websiteMasterData });
        if (!uploaded.isSuccess) return uploaded;
        return common.returnResult(true, 200, 'Images ready', { assets: uploaded.meta.assets, maxImages });
    } catch (err) {
        throw err;
    }
};

/**
 * Step 2 (inside the lock): the images array to save, planned again against
 * the record as re-read under the lock. Success meta: { images, removedAssetIds }.
 */
const finalizeImages = ({ config, currentImages, imageOrder, assets, maxImages }) => {
    try {
        const plan = planImages({ currentImages, imageOrder, newFileCount: assets.length, maxImages, recordLabel: config.recordLabel });
        if (!plan.isSuccess) return plan;

        const byId = new Map(currentImages.map((image) => [String(image.assetId), image]));
        const images = plan.meta.slots.map((slot) => {
            const source = slot.newIndex !== undefined ? assets[slot.newIndex] : byId.get(slot.assetId);
            return {
                assetId: slot.newIndex !== undefined ? source._id : source.assetId,
                url: source.url,
                width: source.width ?? null,
                height: source.height ?? null
            };
        });
        return common.returnResult(true, 200, 'Images final', { images, removedAssetIds: plan.meta.removedAssetIds });
    } catch (err) {
        throw err;
    }
};

// For the browser: ids encoded, only what is needed to show them.
const formatImages = (images) => {
    try {
        return (images || []).map((image) => ({
            _id: common.encodeId(image.assetId),
            url: image.url,
            width: image.width ?? null,
            height: image.height ?? null
        }));
    } catch (err) {
        throw err;
    }
};

export default {
    getImageRules,
    decodeImageOrder,
    prepareImages,
    finalizeImages,
    discardImages,
    formatImages
};
