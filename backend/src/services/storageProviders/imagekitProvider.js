import fs from 'node:fs';
import ImageKit, { toFile } from '@imagekit/nodejs';
import { STORAGE_AREAS } from '../../constants/storageConstants.js';

// ImageKit adapter. The account is passed on every call: a client is built
// per call from it and nothing is configured process-wide.
//
// The SDK silently falls back to process.env.IMAGEKIT_PRIVATE_KEY for any
// option the constructor is not given - that would put a vendor's file in the
// platform's account - so the credentials are checked here and baseURL is
// always passed explicitly.
const API_BASE_URL = 'https://api.imagekit.io';
const UPLOAD_TIMEOUT_MS = 2 * 60 * 1000;
// ImageKit has no chunked upload: a video goes up in one request.
const VIDEO_UPLOAD_TIMEOUT_MS = 15 * 60 * 1000;

const createClient = (credentials, timeout) => {
    try {
        if (!credentials || !credentials.privateKey || !credentials.urlEndpoint) {
            throw new Error('ImageKit credentials are incomplete (urlEndpoint and privateKey are required).');
        }
        return new ImageKit({
            privateKey: credentials.privateKey,
            baseURL: API_BASE_URL,
            // Uploads are not idempotent and a read stream can't be replayed.
            maxRetries: 0,
            timeout
        });
    } catch (err) {
        throw err;
    }
};

// ImageKit optimises images when it DELIVERS them (format conversion and a
// lower quality, both on by default in every account). tr=orig-true makes it
// serve the original file exactly as uploaded.
const buildUrl = (credentials, filePath, area) => {
    try {
        const url = `${String(credentials.urlEndpoint).replace(/\/+$/, '')}${filePath}`;
        return area === STORAGE_AREAS.IMAGE ? `${url}?tr=orig-true` : url;
    } catch (err) {
        throw err;
    }
};

// source: { buffer } or { filePath }  ->  { url, key }
const upload = async (source, target, credentials) => {
    try {
        const timeout = target.area === STORAGE_AREAS.VIDEO ? VIDEO_UPLOAD_TIMEOUT_MS : UPLOAD_TIMEOUT_MS;
        const client = createClient(credentials, timeout);
        const fileName = `${target.fileName}.${target.extension}`;
        const file = source.filePath
            ? fs.createReadStream(source.filePath)
            : await toFile(source.buffer, fileName, { type: target.contentType });

        const result = await client.files.upload({
            file,
            fileName,
            folder: `/${target.folder}`,
            // The name is already random - ImageKit must not change it.
            useUniqueFileName: false
        });

        if (!result || !result.fileId || !result.filePath) {
            throw new Error('ImageKit upload did not return a fileId.');
        }
        // key = fileId: ImageKit finds and deletes files by fileId only.
        return { url: buildUrl(credentials, result.filePath, target.area), key: result.fileId };
    } catch (err) {
        throw err;
    }
};

export default { upload };
