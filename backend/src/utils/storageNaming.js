import crypto from 'node:crypto';
import { PROVIDER_CREDENTIAL_FIELDS } from '../constants/storageConstants.js';

// Names used when storing files and provider accounts.

// Name a credential field is stored under in CompanyMaster.storageCredentials:
// secrets as encrypted<Field> (e.g. apiSecret -> encryptedApiSecret), the
// rest as-is.
export const getStoredCredentialFieldName = (provider, field) => {
    try {
        return PROVIDER_CREDENTIAL_FIELDS[provider].encrypted.includes(field)
            ? `encrypted${field.charAt(0).toUpperCase()}${field.slice(1)}`
            : field;
    } catch (err) {
        throw err;
    }
};

// The vendor's folder name in every provider. It must keep vendors apart
// without revealing the vendorId, so it is a one-way HMAC of the vendorId
// (keyed with CREDENTIALS_ENCRYPTION_KEY): always the same for a vendor,
// impossible to turn back into the id. Cached per vendor - it never changes.
const folderCache = new Map();
const FOLDER_CACHE_LIMIT = 5000;
let folderKey = null;

export const getVendorStorageFolder = (vendorId) => {
    try {
        const id = String(vendorId);
        const cached = folderCache.get(id);
        if (cached) return cached;

        if (!folderKey) {
            const hex = process.env.CREDENTIALS_ENCRYPTION_KEY || '';
            if (!/^[0-9a-fA-F]{64}$/.test(hex)) {
                throw new Error('CREDENTIALS_ENCRYPTION_KEY must be set to 64 hex characters (32 bytes).');
            }
            folderKey = Buffer.from(hex, 'hex');
        }

        // 'v' + 20 hex chars: 80 bits - no realistic collision between vendors.
        const folder = `v${crypto.createHmac('sha256', folderKey).update(`storage-folder:${id}`).digest('hex').slice(0, 20)}`;
        if (folderCache.size >= FOLDER_CACHE_LIMIT) folderCache.clear();
        folderCache.set(id, folder);
        return folder;
    } catch (err) {
        throw err;
    }
};

// Where a new file goes, relative to the provider's root:
//   <vendor folder>/<module>/<random name>.<extension>
// The file name is random (never the user's own name), so no id or personal
// detail appears in a URL and two uploads never overwrite each other.
export const buildStoragePath = ({ vendorId, module, extension }) => {
    try {
        const folder = `${getVendorStorageFolder(vendorId)}/${module}`;
        const fileName = crypto.randomBytes(16).toString('hex');
        return { folder, fileName, extension, path: `${folder}/${fileName}.${extension}` };
    } catch (err) {
        throw err;
    }
};
