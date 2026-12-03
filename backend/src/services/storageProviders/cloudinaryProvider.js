import { v2 as cloudinary } from 'cloudinary';
import { STORAGE_AREAS } from '../../constants/storageConstants.js';

// Cloudinary adapter. The account is passed on EVERY call (the vendor's own
// or the platform's). cloudinary.config() must never be called anywhere: it
// is process-wide, so it would mix vendors' accounts up.
//
// Files are stored exactly as sent - no upload transformation - and the URL
// returned has no delivery transformation, so it serves the original bytes.

const RESOURCE_TYPES = Object.freeze({
    [STORAGE_AREAS.IMAGE]: 'image',
    [STORAGE_AREAS.VIDEO]: 'video',
    // 'raw' keeps any document byte-for-byte (image/video types would convert it).
    [STORAGE_AREAS.FILE]: 'raw'
});

const UPLOAD_TIMEOUT_MS = 2 * 60 * 1000;
const VIDEO_UPLOAD_TIMEOUT_MS = 15 * 60 * 1000;
// Cloudinary's chunked upload is required for large videos.
const VIDEO_CHUNK_SIZE = 6 * 1024 * 1024;

const buildOptions = (target, credentials) => {
    try {
        const resourceType = RESOURCE_TYPES[target.area];
        return {
            cloud_name: credentials.cloudName,
            api_key: credentials.apiKey,
            api_secret: credentials.apiSecret,
            secure: true,
            resource_type: resourceType,
            // raw files need the extension in the public_id to download with
            // a usable name; images/videos get it from Cloudinary's format.
            public_id: resourceType === 'raw'
                ? `${target.folder}/${target.fileName}.${target.extension}`
                : `${target.folder}/${target.fileName}`,
            overwrite: false,
            unique_filename: false,
            use_filename: false,
            timeout: target.area === STORAGE_AREAS.VIDEO ? VIDEO_UPLOAD_TIMEOUT_MS : UPLOAD_TIMEOUT_MS
        };
    } catch (err) {
        throw err;
    }
};

// source: { buffer } or { filePath }  ->  { url, key }
const upload = (source, target, credentials) => {
    return new Promise((resolve, reject) => {
        try {
            const options = buildOptions(target, credentials);
            const done = (err, result) => {
                try {
                    if (err) return reject(err);
                    if (!result || !result.secure_url || !result.public_id) {
                        return reject(new Error('Cloudinary upload did not return a URL.'));
                    }
                    resolve({ url: result.secure_url, key: result.public_id });
                } catch (callbackErr) {
                    reject(callbackErr);
                }
            };

            if (source.filePath) {
                if (target.area === STORAGE_AREAS.VIDEO) {
                    cloudinary.uploader.upload_large(source.filePath, { ...options, chunk_size: VIDEO_CHUNK_SIZE }, done);
                } else {
                    cloudinary.uploader.upload(source.filePath, options, done);
                }
                return;
            }

            cloudinary.uploader.upload_stream(options, done).end(source.buffer);
        } catch (err) {
            reject(err);
        }
    });
};

export default { upload };
