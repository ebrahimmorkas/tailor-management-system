import fs from 'node:fs';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { Upload } from '@aws-sdk/lib-storage';
import { STORAGE_PROVIDERS } from '../../constants/storageConstants.js';

// Amazon S3 and Cloudflare R2 adapter (same API; only the client and the
// public URL differ). The account is passed on every call, so a client is
// built for the call and destroyed after it - never one shared client bound
// to a single account.

// File names are random and never reused, so a stored file never changes:
// browsers and CDNs may cache it for a year (less bandwidth for everyone).
const CACHE_CONTROL = 'public, max-age=31536000, immutable';
// Parts of a streamed (video) upload - S3's minimum is 5 MB.
const STREAM_PART_SIZE = 8 * 1024 * 1024;

const createClient = (provider, credentials) => {
    try {
        const s3Credentials = {
            accessKeyId: credentials.accessKeyId,
            secretAccessKey: credentials.secretAccessKey
        };
        if (provider === STORAGE_PROVIDERS.R2) {
            return new S3Client({
                region: 'auto',
                endpoint: credentials.endpoint || `https://${credentials.accountId}.r2.cloudflarestorage.com`,
                credentials: s3Credentials
            });
        }
        return new S3Client({ region: credentials.region, credentials: s3Credentials });
    } catch (err) {
        throw err;
    }
};

const buildObjectUrl = (provider, credentials, key) => {
    try {
        if (provider === STORAGE_PROVIDERS.R2) {
            return `${String(credentials.publicUrl).replace(/\/+$/, '')}/${key}`;
        }
        return `https://${credentials.bucket}.s3.${credentials.region}.amazonaws.com/${key}`;
    } catch (err) {
        throw err;
    }
};

const createS3Provider = (provider) => {
    try {
        // source: { buffer } or { filePath }  ->  { url, key }
        const upload = async (source, target, credentials) => {
            const client = createClient(provider, credentials);
            try {
                const key = target.path;
                const params = {
                    Bucket: credentials.bucket,
                    Key: key,
                    ContentType: target.contentType,
                    CacheControl: CACHE_CONTROL
                };

                if (source.filePath) {
                    // Streamed off disk in parts - the file is never whole in memory.
                    const uploader = new Upload({
                        client,
                        params: { ...params, Body: fs.createReadStream(source.filePath) },
                        partSize: STREAM_PART_SIZE,
                        queueSize: 2
                    });
                    await uploader.done();
                } else {
                    await client.send(new PutObjectCommand({ ...params, Body: source.buffer }));
                }

                return { url: buildObjectUrl(provider, credentials, key), key };
            } catch (err) {
                throw err;
            } finally {
                client.destroy();
            }
        };

        return { upload };
    } catch (err) {
        throw err;
    }
};

export const awsProvider = createS3Provider(STORAGE_PROVIDERS.AWS);
export const r2Provider = createS3Provider(STORAGE_PROVIDERS.R2);
