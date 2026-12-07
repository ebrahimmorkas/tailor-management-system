import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';
import common from '../utils/common.js';
import logger from '../utils/logger.js';
import { AREA_CONFIG, ORIGINAL_NAME_MAX_LENGTH } from '../constants/storageConstants.js';
import { getExtension, getAllowedFormats, getMaxSizeMB, getMaxCount, getAreaTitle } from '../utils/uploadRules.js';

// Reads ONE uploaded file (multipart/form-data) onto req.file - or, with
// maxCount, up to that many onto req.files (always an array) - for a module's
// route. Put it AFTER the route's authenticate / authorize / write-permission
// middlewares, so nobody without write access can even send a file:
//
//   router.post('/create-embroidery', ...write,
//       storageUpload({ area: 'image', fieldName: 'image', maxSizeField: 'imageSizeAllowedInEmbroidery' }),
//       validate(createEmbroiderySchema, 'body'),
//       embroideryMasterController.createEmbroidery);
//
// Then call mediaUploadService.uploadMedia(...) with req.file. No file sent
// is not an error here - the module decides whether its file is required.
//
// Several files in one field:
//   storageUpload({ area: 'image', fieldName: 'images', maxSizeField: 'imageSizeAllowedInEmbroidery',
//       maxCount: { field: 'numberOfImagesAllowedInEmbroidery', fallback: 5, hardMax: 20 } })
// The count is this vendor's CompanyMaster[maxCount.field] (fallback when the
// field is missing), never above hardMax; each file is size-checked on its own.
//
// The limits are enforced WHILE the file arrives, so an oversized or
// disallowed file is stopped before it fills memory or disk:
//   size    - CompanyMaster[maxSizeField] (MB), this vendor's limit
//   formats - WebsiteMaster.allowed<Area>Format (the extension; the real
//             content is checked afterwards by mediaUploadService)
// Images and files are held in memory; videos go to a temp file, which is
// deleted once the response is sent, whatever happened.

const TEMP_DIR = path.join(os.tmpdir(), 'tms-uploads');
const BYTES_PER_MB = 1024 * 1024;

// The other (text) form fields sent with the file, e.g. the embroidery name.
const FIELD_LIMITS = Object.freeze({
    fields: 50,
    fieldNameSize: 100,
    fieldSize: 100 * 1024,
    parts: 52
});

let tempDirReady = false;

const diskStorage = multer.diskStorage({
    destination: (req, file, cb) => {
        try {
            if (!tempDirReady) {
                fs.mkdirSync(TEMP_DIR, { recursive: true });
                tempDirReady = true;
            }
            cb(null, TEMP_DIR);
        } catch (err) {
            cb(err);
        }
    },
    // Random name - the user's file name never touches the disk.
    filename: (req, file, cb) => {
        try {
            cb(null, crypto.randomBytes(16).toString('hex'));
        } catch (err) {
            cb(err);
        }
    }
});

const memoryStorage = multer.memoryStorage();

const removeTempFile = (filePath) => {
    try {
        if (!filePath) return;
        fs.unlink(filePath, (err) => {
            if (err && err.code !== 'ENOENT') logger.logWarning('Could not delete an upload temp file', { error: err });
        });
    } catch (err) {
        logger.logWarning('Could not delete an upload temp file', { error: err });
    }
};

const FIELD_NAME_PATTERN = /^[A-Za-z][A-Za-z0-9_]{0,49}$/;

const storageUpload = ({ area, fieldName, maxSizeField, maxCount = null }) => {
    try {
        // Checked once, when the route is defined - a wrong call is a bug
        // that must stop the server from starting, not fail on every request.
        const areaConfig = AREA_CONFIG[area];
        if (!areaConfig) throw new Error(`storageUpload: unknown area "${area}"`);
        if (!FIELD_NAME_PATTERN.test(String(fieldName || ''))) {
            throw new Error(`storageUpload: invalid fieldName "${fieldName}"`);
        }
        if (!maxSizeField || typeof maxSizeField !== 'string') {
            throw new Error('storageUpload: maxSizeField (the CompanyMaster field holding the size limit in MB) is required');
        }
        if (maxCount !== null) {
            if (!maxCount || typeof maxCount.field !== 'string' || !maxCount.field
                || !Number.isInteger(maxCount.fallback) || maxCount.fallback < 0
                || !Number.isInteger(maxCount.hardMax) || maxCount.hardMax < 1) {
                throw new Error('storageUpload: maxCount must be { field, fallback (>= 0), hardMax (>= 1) }');
            }
            // Several videos would each sit in a temp file - not supported.
            if (areaConfig.holdIn === 'disk') {
                throw new Error(`storageUpload: maxCount is not supported for the "${area}" area`);
            }
        }
        return createUploadMiddleware({ area, areaConfig, fieldName, maxSizeField, maxCount });
    } catch (err) {
        throw err;
    }
};

const createUploadMiddleware = ({ area, areaConfig, fieldName, maxSizeField, maxCount }) => {
    try {
        const useDisk = areaConfig.holdIn === 'disk';
        return buildHandler({ area, areaConfig, fieldName, maxSizeField, maxCount, useDisk });
    } catch (err) {
        throw err;
    }
};

const buildHandler = ({ area, areaConfig, fieldName, maxSizeField, maxCount, useDisk }) => {
    return (req, res, next) => {
        try {
            const maxSizeMB = getMaxSizeMB(req.companyMasterData, maxSizeField, area);
            const allowedFormats = getAllowedFormats(area, req.websiteMasterData);
            // Files are optional: when uploads are not set up (no size limit
            // for this vendor, or no allowed formats), the rest of the form is
            // still received and saved - only a request that actually carries
            // a file is refused, with a message saying why.
            const notSetUpReason = !maxSizeMB
                ? `${getAreaTitle(area)} uploads are not set up for your account yet`
                : allowedFormats.length === 0 ? `${getAreaTitle(area)} uploads are not available right now` : null;

            // Several files: this vendor's per-record count. One file otherwise.
            const isMulti = maxCount !== null;
            const fileCount = notSetUpReason
                ? 0
                : isMulti ? getMaxCount(req.companyMasterData, maxCount.field, maxCount.fallback, maxCount.hardMax) : 1;

            if (useDisk) {
                // Runs after the response, however the request ended.
                res.once('close', () => removeTempFile(req.file?.path));
            }

            const upload = multer({
                storage: useDisk ? diskStorage : memoryStorage,
                limits: {
                    ...FIELD_LIMITS,
                    files: fileCount,
                    parts: FIELD_LIMITS.fields + fileCount,
                    // Integer bytes: busboy only fires its limit on an exact match.
                    fileSize: notSetUpReason ? 0 : Math.floor(maxSizeMB * BYTES_PER_MB)
                },
                fileFilter: (fileReq, file, cb) => {
                    try {
                        if (notSetUpReason) {
                            return cb(Object.assign(
                                new Error(`${notSetUpReason}, so the ${areaConfig.label}(s) could not be saved. Remove them to save without, or contact support.`),
                                { status: 422 }
                            ));
                        }
                        if (String(file.originalname || '').length > ORIGINAL_NAME_MAX_LENGTH) {
                            return cb(Object.assign(new Error(`File name is too long (max ${ORIGINAL_NAME_MAX_LENGTH} characters).`), { status: 400 }));
                        }
                        const extension = getExtension(file.originalname);
                        if (!allowedFormats.includes(extension)) {
                            return cb(Object.assign(
                                new Error(`${extension ? `.${extension} files are` : 'This file type is'} not allowed. Allowed formats: ${allowedFormats.join(', ')}.`),
                                { status: 400 }
                            ));
                        }
                        cb(null, true);
                    } catch (err) {
                        cb(err);
                    }
                }
            });
            const receive = isMulti ? upload.array(fieldName, fileCount) : upload.single(fieldName);

            receive(req, res, (err) => {
                try {
                    if (!err) return next();

                    if (err instanceof multer.MulterError) {
                        if (notSetUpReason && (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE' || err.code === 'LIMIT_FILE_SIZE')) {
                            logger.logWarning('A file was sent but uploads are not set up', { vendorId: req.vendorId, area, maxSizeField, reason: notSetUpReason });
                            return common.sendError(res, 422, `${notSetUpReason}, so the ${areaConfig.label}(s) could not be saved. Remove them to save without, or contact support.`);
                        }
                        if (err.code === 'LIMIT_FILE_SIZE') {
                            return common.sendError(res, 413, `File is too large. The maximum allowed size is ${maxSizeMB} MB.`);
                        }
                        if (err.code === 'LIMIT_UNEXPECTED_FILE' || err.code === 'LIMIT_FILE_COUNT') {
                            if (!isMulti) return common.sendError(res, 400, `Send exactly one file, in the "${fieldName}" field.`);
                            // An unexpected field name is the client's bug; too many is the user's.
                            if (err.field && err.field !== fieldName) return common.sendError(res, 400, `Send the files in the "${fieldName}" field.`);
                            return common.sendError(res, 400, `You can upload at most ${fileCount} ${areaConfig.label}(s) here.`);
                        }
                        return common.sendError(res, 400, 'The upload request is invalid.');
                    }
                    if (err.status === 400 || err.status === 422) {
                        return common.sendError(res, err.status, err.message);
                    }
                    // A malformed multipart body is the client's fault.
                    if (/multipart|boundary|unexpected end of form/i.test(err.message || '')) {
                        return common.sendError(res, 400, 'The upload request is invalid.');
                    }
                    logger.logException('Exception while receiving an upload', { error: err, area });
                } catch (callbackErr) {
                    logger.logException('Exception in storageUpload middleware', { error: callbackErr });
                }
            });
        } catch (err) {
            logger.logException('Exception in storageUpload middleware', { error: err });
        }
    };
};

export default storageUpload;
