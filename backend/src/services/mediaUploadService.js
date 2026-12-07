import mongoose from 'mongoose';
import sharp from 'sharp';
import { fileTypeFromBuffer, fileTypeFromFile } from 'file-type';
import StorageAsset from '../models/StorageAsset.js';
import storageCredentialsService from './storageCredentialsService.js';
import getStorageProvider from './storageProviders/storageProviderFactory.js';
import { getExtension, getAllowedFormats, getMaxSizeMB, getAreaTitle } from '../utils/uploadRules.js';
import { buildStoragePath } from '../utils/storageNaming.js';
import common from '../utils/common.js';
import logger from '../utils/logger.js';
import {
    STORAGE_AREAS,
    AREA_CONFIG,
    SUPPORTED_FORMATS,
    CONTENT_TYPES,
    MODULE_NAME_PATTERN,
    ORIGINAL_NAME_MAX_LENGTH
} from '../constants/storageConstants.js';

/*
|--------------------------------------------------------------------------
| MEDIA UPLOADS (images, videos, files) - used by modules, not by routes
|--------------------------------------------------------------------------
| A module's route runs its write-permission middlewares, then
| storageUpload(...) (middlewares/storageUpload.js), and its service calls:
|
|   uploadMedia({ area, vendorId, module, file: req.file, userId,
|                 maxSizeField, companyMasterData, websiteMasterData })
|   replaceMedia({ ...same, assetId })   new file in, old one marked 'D'
|   deleteMedia({ area, vendorId, assetId, userId })   marked 'D'
|   deleteManyMedia({ area, vendorId, assetIds, userId })   all marked 'D'
|   getMediaById({ area, vendorId, assetId })
|
| assetId is the RAW StorageAsset _id (decode ids from the browser first).
| Every query is scoped to vendorId, so one vendor can never reach another's
| assets. 'D' only marks the record - the file stays at the provider.
|
| Images are stored so they look EXACTLY as uploaded: nothing is resized or
| re-encoded lossily. A PNG is re-compressed losslessly (identical pixels,
| colour profile kept) and the smaller one stored; every other format is
| stored byte-for-byte.
*/

// One image at a time, no decoded-image cache: little RAM and CPU, at the
// cost of speed when many large PNGs arrive together.
sharp.cache(false);
sharp.concurrency(1);

// Refuses decompression bombs (a tiny file that decodes to a huge image).
// 200 MP covers every phone and camera photo.
const MAX_IMAGE_PIXELS = 200_000_000;

// The fields of a StorageAsset a module (and through it the browser) may see.
// provider / key / storageAccount stay internal.
const PUBLIC_FIELDS = '_id area module url originalName extension mimeType size width height status createdAt updatedAt';

const toPublicAsset = (assetDoc) => {
    try {
        const asset = assetDoc.toObject ? assetDoc.toObject() : assetDoc;
        return {
            _id: asset._id,
            area: asset.area,
            module: asset.module,
            url: asset.url,
            originalName: asset.originalName,
            extension: asset.extension,
            mimeType: asset.mimeType,
            size: asset.size,
            width: asset.width,
            height: asset.height,
            status: asset.status,
            createdAt: asset.createdAt,
            updatedAt: asset.updatedAt
        };
    } catch (err) {
        throw err;
    }
};

// Control characters and path separators removed; for display only.
const cleanOriginalName = (originalName) => {
    try {
        return String(originalName || '')
            .replace(/[\u0000-\u001F\u007F/\\]/g, '')
            .trim()
            .slice(0, ORIGINAL_NAME_MAX_LENGTH) || null;
    } catch (err) {
        throw err;
    }
};

// Valid UTF-8 text with no NUL bytes - for formats with no magic bytes (csv, txt).
const utf8Decoder = new TextDecoder('utf-8', { fatal: true });
const isPlainText = (buffer) => {
    try {
        if (!buffer || buffer.length === 0 || buffer.includes(0)) return false;
        utf8Decoder.decode(buffer);
        return true;
    } catch (err) {
        // A decode error is the answer "not text", not a failure.
        if (err instanceof TypeError) return false;
        throw err;
    }
};

// Checks the arguments a module passes in. A wrong one is a bug in the
// module, so it throws instead of answering the user.
const assertCallArguments = ({ area, vendorId, module }) => {
    try {
        if (!AREA_CONFIG[area]) throw new Error(`mediaUploadService: unknown area "${area}"`);
        if (!mongoose.isValidObjectId(vendorId)) throw new Error('mediaUploadService: a valid vendorId is required');
        if (module !== undefined && !MODULE_NAME_PATTERN.test(String(module))) {
            throw new Error(`mediaUploadService: invalid module name "${module}" (lowercase letters, digits and hyphens)`);
        }
    } catch (err) {
        throw err;
    }
};

// Checks the file against the vendor's limit, the allowed formats and its
// REAL content (magic bytes), so a renamed or corrupt file is refused before
// any provider is called. Success meta: { extension, contentType }.
const checkFile = async ({ area, file, maxSizeField, companyMasterData, websiteMasterData }) => {
    try {
        const areaConfig = AREA_CONFIG[area];
        if (!file || (!file.buffer && !file.path)) {
            return common.returnResult(false, 400, `Please choose ${area === STORAGE_AREAS.IMAGE ? 'an' : 'a'} ${areaConfig.label} to upload.`);
        }
        if (!file.size) {
            return common.returnResult(false, 400, 'The uploaded file is empty.');
        }

        // Also enforced while receiving (storageUpload) - checked again here
        // so the service is safe whoever calls it.
        const maxSizeMB = getMaxSizeMB(companyMasterData, maxSizeField, area);
        if (!maxSizeMB) {
            logger.logWarning('Upload size limit not configured in CompanyMaster', { area, maxSizeField });
            return common.returnResult(false, 503, `${getAreaTitle(area)} uploads are not set up for your account yet. Please contact support.`);
        }
        if (file.size > maxSizeMB * 1024 * 1024) {
            return common.returnResult(false, 413, `File is too large. The maximum allowed size is ${maxSizeMB} MB.`);
        }

        const allowedFormats = getAllowedFormats(area, websiteMasterData);
        const extension = getExtension(file.originalname);
        if (!allowedFormats.includes(extension)) {
            return common.returnResult(false, 400, `${extension ? `.${extension} files are` : 'This file type is'} not allowed. Allowed formats: ${allowedFormats.join(', ') || 'none'}.`);
        }

        const expectedMime = SUPPORTED_FORMATS[area][extension];
        if (expectedMime === null) {
            if (!file.buffer || !isPlainText(file.buffer)) {
                return common.returnResult(false, 400, `The file is not a valid .${extension} file.`);
            }
        } else {
            const detected = file.buffer ? await fileTypeFromBuffer(file.buffer) : await fileTypeFromFile(file.path);
            if (!detected || detected.mime !== expectedMime) {
                return common.returnResult(false, 400, `The file's content is not a valid .${extension} ${areaConfig.label}.`);
            }
        }

        return common.returnResult(true, 200, 'File is valid', { extension, contentType: CONTENT_TYPES[extension] });
    } catch (err) {
        throw err;
    }
};

// Reads the image's size and, for a PNG, re-compresses it LOSSLESSLY. The
// original bytes are kept whenever:
//   - it is not a PNG (JPEG / WebP / GIF / AVIF cannot be re-encoded without
//     changing pixels), or
//   - the PNG is animated, 16-bit or rotated by EXIF (re-encoding would change
//     how it looks), or
//   - the re-compressed one is not smaller.
// Success meta: { buffer, width, height }.
const prepareImage = async (buffer) => {
    try {
        let metadata;
        try {
            metadata = await sharp(buffer, { failOn: 'error', limitInputPixels: MAX_IMAGE_PIXELS }).metadata();
        } catch (readErr) {
            // An unreadable image is the uploader's problem, not the server's.
            logger.logDebug('Uploaded image could not be read', { message: readErr.message });
            return common.returnResult(false, 400, 'The image is damaged or could not be read.');
        }
        if (!metadata.width || !metadata.height) {
            return common.returnResult(false, 400, 'The image is damaged or could not be read.');
        }
        if (metadata.width * metadata.height > MAX_IMAGE_PIXELS) {
            return common.returnResult(false, 400, 'The image dimensions are too large.');
        }

        const isRotated = metadata.orientation && metadata.orientation !== 1;
        // EXIF orientations 5-8 swap width and height on screen.
        const swapsSides = isRotated && metadata.orientation >= 5;
        const result = {
            buffer,
            width: swapsSides ? metadata.height : metadata.width,
            height: swapsSides ? metadata.width : metadata.height
        };

        const canRecompress = metadata.format === 'png'
            && metadata.depth === 'uchar'
            && (metadata.pages || 1) === 1
            && !isRotated;

        if (canRecompress) {
            try {
                const recompressed = await sharp(buffer, { failOn: 'error', limitInputPixels: MAX_IMAGE_PIXELS })
                    .keepIccProfile()
                    .png({ compressionLevel: 9, adaptiveFiltering: true, palette: false })
                    .toBuffer();
                if (recompressed.length < buffer.length) result.buffer = recompressed;
            } catch (optimiseErr) {
                // The original is still a valid image - store it as it is.
                logger.logWarning('Lossless PNG re-compression failed - storing the original', { error: optimiseErr });
            }
        }

        return common.returnResult(true, 200, 'Image ready', result);
    } catch (err) {
        throw err;
    }
};

// Checks, prepares and sends the file to the right provider, and records it.
// Shared by uploadMedia and replaceMedia. Success meta: { asset } (document).
const storeFile = async ({ area, vendorId, module, file, userId, maxSizeField, companyMasterData, websiteMasterData }) => {
    try {
        const check = await checkFile({ area, file, maxSizeField, companyMasterData, websiteMasterData });
        if (!check.isSuccess) return check;
        const { extension, contentType } = check.meta;

        let source = file.buffer ? { buffer: file.buffer } : { filePath: file.path };
        let size = file.size;
        let width = null;
        let height = null;

        if (area === STORAGE_AREAS.IMAGE) {
            const prepared = await prepareImage(file.buffer);
            if (!prepared.isSuccess) return prepared;
            source = { buffer: prepared.meta.buffer };
            size = prepared.meta.buffer.length;
            width = prepared.meta.width;
            height = prepared.meta.height;
        }

        const target = await storageCredentialsService.resolveUploadTarget({ area, vendorId, companyMasterData, websiteMasterData });
        if (!target.isSuccess) return target;
        const { provider, credentials, storageAccount, credentialSource } = target.meta;

        const storagePath = buildStoragePath({ vendorId, module, extension });
        let stored;
        try {
            stored = await getStorageProvider(provider).upload(source, { ...storagePath, area, contentType }, credentials);
        } catch (providerErr) {
            // The provider refused or could not be reached (bad credentials,
            // quota, network) - answer the user plainly; the details are logged.
            logger.logWarning('Upload to the storage provider failed', { error: providerErr, vendorId, area, provider, storageAccount });
            return common.returnResult(false, 502, `The ${AREA_CONFIG[area].label} could not be uploaded right now. Please try again later.`);
        }

        const asset = await StorageAsset.create({
            vendorId,
            area,
            module,
            provider,
            url: stored.url,
            key: stored.key,
            storageAccount,
            credentialSource,
            originalName: cleanOriginalName(file.originalname),
            extension,
            mimeType: contentType,
            size,
            width,
            height,
            status: 'A',
            createdBy: userId
        });

        logger.logInfo('File uploaded', { vendorId, area, module, provider, assetId: asset._id, size });
        return common.returnResult(true, 201, `${getAreaTitle(area)} uploaded successfully`, { asset });
    } catch (err) {
        throw err;
    }
};

// Uploads a new file for a module. Success meta: { asset } (public fields).
const uploadMedia = async ({ area, vendorId, module, file, userId, maxSizeField, companyMasterData, websiteMasterData }) => {
    try {
        assertCallArguments({ area, vendorId, module });
        const result = await storeFile({ area, vendorId, module, file, userId, maxSizeField, companyMasterData, websiteMasterData });
        if (!result.isSuccess) return result;
        return common.returnResult(true, result.statusCode, result.message, { asset: toPublicAsset(result.meta.asset) });
    } catch (err) {
        throw err;
    }
};

// Replaces an existing asset: the new file is uploaded FIRST (into the same
// module), and only then is the old asset marked 'D' - so if the upload
// fails, the old file stays in use. Success meta: { asset } (the NEW one -
// the module must store its _id / url in place of the old one).
const replaceMedia = async ({ area, vendorId, assetId, file, userId, maxSizeField, companyMasterData, websiteMasterData }) => {
    try {
        assertCallArguments({ area, vendorId });
        if (!mongoose.isValidObjectId(assetId)) {
            return common.returnResult(false, 400, 'Invalid file id.');
        }

        const existing = await StorageAsset.findOne({ _id: assetId, vendorId, area, status: { $ne: 'D' } })
            .select('_id module')
            .lean();
        if (!existing) {
            return common.returnResult(false, 404, `${getAreaTitle(area)} not found.`);
        }

        const result = await storeFile({ area, vendorId, module: existing.module, file, userId, maxSizeField, companyMasterData, websiteMasterData });
        if (!result.isSuccess) return result;

        const now = new Date();
        await StorageAsset.updateOne(
            { _id: existing._id, vendorId, status: { $ne: 'D' } },
            { $set: { status: 'D', deletedBy: userId, deletedAt: now, updatedBy: userId } }
        );

        logger.logInfo('File replaced', { vendorId, area, oldAssetId: existing._id, newAssetId: result.meta.asset._id });
        return common.returnResult(true, 200, `${getAreaTitle(area)} replaced successfully`, { asset: toPublicAsset(result.meta.asset) });
    } catch (err) {
        throw err;
    }
};

// Marks an asset deleted ('D'). The file itself stays at the provider.
const deleteMedia = async ({ area, vendorId, assetId, userId }) => {
    try {
        assertCallArguments({ area, vendorId });
        if (!mongoose.isValidObjectId(assetId)) {
            return common.returnResult(false, 400, 'Invalid file id.');
        }

        const result = await StorageAsset.updateOne(
            { _id: assetId, vendorId, area, status: { $ne: 'D' } },
            { $set: { status: 'D', deletedBy: userId, deletedAt: new Date(), updatedBy: userId } }
        );
        if (result.matchedCount === 0) {
            return common.returnResult(false, 404, `${getAreaTitle(area)} not found.`);
        }

        logger.logInfo('File marked deleted', { vendorId, area, assetId });
        return common.returnResult(true, 200, `${getAreaTitle(area)} deleted successfully`);
    } catch (err) {
        throw err;
    }
};

// Marks several assets deleted ('D') in one write - e.g. every image of a
// record that was deleted. Ids that are invalid, another vendor's or already
// deleted are skipped. Success meta: { deletedCount }.
const deleteManyMedia = async ({ area, vendorId, assetIds, userId }) => {
    try {
        assertCallArguments({ area, vendorId });
        const ids = [...new Set((assetIds || []).map(String))].filter((id) => mongoose.isValidObjectId(id));
        if (ids.length === 0) {
            return common.returnResult(true, 200, 'Nothing to delete', { deletedCount: 0 });
        }

        const result = await StorageAsset.updateMany(
            { _id: { $in: ids }, vendorId, area, status: { $ne: 'D' } },
            { $set: { status: 'D', deletedBy: userId, deletedAt: new Date(), updatedBy: userId } }
        );

        logger.logInfo('Files marked deleted', { vendorId, area, count: result.modifiedCount });
        return common.returnResult(true, 200, `${getAreaTitle(area)}s deleted successfully`, { deletedCount: result.modifiedCount });
    } catch (err) {
        throw err;
    }
};

// One asset of this vendor that is not deleted. Success meta: { asset }.
const getMediaById = async ({ area, vendorId, assetId }) => {
    try {
        assertCallArguments({ area, vendorId });
        if (!mongoose.isValidObjectId(assetId)) {
            return common.returnResult(false, 400, 'Invalid file id.');
        }

        const asset = await StorageAsset.findOne({ _id: assetId, vendorId, area, status: { $ne: 'D' } })
            .select(PUBLIC_FIELDS)
            .lean();
        if (!asset) {
            return common.returnResult(false, 404, `${getAreaTitle(area)} not found.`);
        }
        return common.returnResult(true, 200, 'File fetched successfully', { asset });
    } catch (err) {
        throw err;
    }
};

export default {
    uploadMedia,
    replaceMedia,
    deleteMedia,
    deleteManyMedia,
    getMediaById
};
