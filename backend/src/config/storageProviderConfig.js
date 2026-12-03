import path from 'node:path';
import { fileURLToPath } from 'node:url';

// The PLATFORM's own storage accounts (the website owner's), read from .env.
// One account per provider, shared by images, videos and files.
//
// A vendor uploads to their OWN account (CompanyMaster.storageCredentials)
// when the provider in use is the one they chose. These are used when
// WebsiteMaster forces a provider on every vendor (enforceMain<Area>Service)
// or the vendor has not chosen one - see services/storageCredentialsService.js.
//
// local has no account: it is this server's own disk. Files are written under
// LOCAL_STORAGE_BASE_PATH and served read-only at LOCAL_STORAGE_PUBLIC_PATH
// (see app.js).
//
// Read on first use, not at import time, so .env is always loaded first.
const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

let config = null;

const getStorageProviderConfig = () => {
    try {
        if (config) return config;
        const env = process.env;
        config = Object.freeze({
            cloudinary: {
                cloudName: env.CLOUDINARY_CLOUD_NAME,
                apiKey: env.CLOUDINARY_API_KEY,
                apiSecret: env.CLOUDINARY_API_SECRET
            },
            aws: {
                accessKeyId: env.AWS_ACCESS_KEY_ID,
                secretAccessKey: env.AWS_SECRET_ACCESS_KEY,
                region: env.AWS_REGION,
                bucket: env.AWS_S3_BUCKET
            },
            r2: {
                accountId: env.R2_ACCOUNT_ID,
                accessKeyId: env.R2_ACCESS_KEY_ID,
                secretAccessKey: env.R2_SECRET_ACCESS_KEY,
                bucket: env.R2_BUCKET,
                endpoint: env.R2_ENDPOINT || undefined,
                publicUrl: env.R2_PUBLIC_URL
            },
            imagekit: {
                urlEndpoint: env.IMAGEKIT_URL_ENDPOINT,
                privateKey: env.IMAGEKIT_PRIVATE_KEY
            },
            local: {
                // Absolute folder the files are written to.
                basePath: path.resolve(backendRoot, env.LOCAL_STORAGE_BASE_PATH || 'uploads'),
                // URL path they are served at - under /api so the frontend's
                // /api proxy reaches it with no extra setup.
                publicPath: (env.LOCAL_STORAGE_PUBLIC_PATH || '/api/uploads').replace(/\/+$/, '')
            }
        });
        return config;
    } catch (err) {
        throw err;
    }
};

export default getStorageProviderConfig;
