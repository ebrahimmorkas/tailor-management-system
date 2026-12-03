import CompanyMaster from '../models/CompanyMaster.js';
import getStorageProviderConfig from '../config/storageProviderConfig.js';
import common from '../utils/common.js';
import logger from '../utils/logger.js';
import { getStoredCredentialFieldName } from '../utils/storageNaming.js';
import { getAreaTitle } from '../utils/uploadRules.js';
import {
    STORAGE_PROVIDERS,
    CREDENTIAL_PROVIDERS,
    PROVIDER_CREDENTIAL_FIELDS,
    ACCOUNT_REFERENCE_FIELDS,
    PROVIDER_LABELS,
    AREA_CONFIG,
    CREDENTIAL_SOURCES
} from '../constants/storageConstants.js';

/*
|--------------------------------------------------------------------------
| WHICH PROVIDER AND WHOSE ACCOUNT AN UPLOAD USES
|--------------------------------------------------------------------------
| provider = WebsiteMaster.main<Area>Service when enforceMain<Area>Service is
|            on, else the vendor's own CompanyMaster.<area>Service, else
|            main<Area>Service.
| account  = the provider is the vendor's own choice -> the vendor's own
|            account (CompanyMaster.storageCredentials.<area>.<provider>).
|            Not saved -> the upload is REFUSED with a message; it never
|            silently falls back to the platform's account.
|          = otherwise (forced on them, or they chose none) -> the platform's
|            .env account (config/storageProviderConfig.js).
|
| This service is the ONLY place a vendor's credentials are read and
| decrypted. Decrypted values only ever go straight into a provider call -
| never into a response, the Redis cache or a log.
*/

const getProviderLabel = (provider) => {
    try {
        return PROVIDER_LABELS[provider] || provider;
    } catch (err) {
        throw err;
    }
};

// True when every field this provider needs has a value.
const isAccountComplete = (provider, credentials) => {
    try {
        const fields = PROVIDER_CREDENTIAL_FIELDS[provider];
        if (!fields || !credentials) return false;
        return fields.required.every((field) => typeof credentials[field] === 'string' && credentials[field].trim() !== '');
    } catch (err) {
        throw err;
    }
};

// Same as isAccountComplete for a stored (still encrypted) account - checks
// presence only, decrypts nothing.
const isStoredAccountComplete = (provider, storedAccount) => {
    try {
        const fields = PROVIDER_CREDENTIAL_FIELDS[provider];
        if (!fields || !storedAccount) return false;
        return fields.required.every((field) => {
            const value = storedAccount[getStoredCredentialFieldName(provider, field)];
            return typeof value === 'string' && value.trim() !== '';
        });
    } catch (err) {
        throw err;
    }
};

// The non-secret identity of an account (which cloud / bucket a file is in),
// saved on every StorageAsset. Works on plain or stored accounts - it reads
// only unencrypted fields.
const buildStorageAccountId = (provider, credentials) => {
    try {
        if (provider === STORAGE_PROVIDERS.LOCAL) return STORAGE_PROVIDERS.LOCAL;
        if (!credentials) return null;
        if (provider === STORAGE_PROVIDERS.CLOUDINARY) return `cloudinary:${credentials.cloudName}`;
        if (provider === STORAGE_PROVIDERS.AWS) return `aws:${credentials.region}:${credentials.bucket}`;
        if (provider === STORAGE_PROVIDERS.R2) return `r2:${credentials.accountId}:${credentials.bucket}`;
        if (provider === STORAGE_PROVIDERS.IMAGEKIT) {
            const endpoint = String(credentials.urlEndpoint || '').trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
            return endpoint ? `imagekit:${endpoint.toLowerCase()}` : null;
        }
        return null;
    } catch (err) {
        throw err;
    }
};

// The platform's .env account for a provider, or null when .env doesn't hold
// a complete one. local's "account" is just where files go on disk.
const getPlatformAccount = (provider) => {
    try {
        const config = getStorageProviderConfig();
        if (provider === STORAGE_PROVIDERS.LOCAL) return config.local;
        const credentials = config[provider];
        return isAccountComplete(provider, credentials) ? credentials : null;
    } catch (err) {
        throw err;
    }
};

// Plain-text account (already validated by storageCredentialsValidations) ->
// the shape stored in CompanyMaster.storageCredentials.<area>.<provider>,
// every secret encrypted. Used by utils/storageCredentialsFile.js.
const encryptAccount = (provider, plainAccount) => {
    try {
        const fields = PROVIDER_CREDENTIAL_FIELDS[provider];
        if (!fields) {
            throw new Error(`Unsupported storage provider: ${provider}`);
        }
        const knownFields = [...fields.required, ...fields.optional];
        const stored = {};
        ACCOUNT_REFERENCE_FIELDS.forEach((field) => {
            if (plainAccount[field]) stored[field] = plainAccount[field];
        });
        knownFields.forEach((field) => {
            const value = plainAccount[field];
            if (value === undefined || value === null || value === '') return;
            stored[getStoredCredentialFieldName(provider, field)] = fields.encrypted.includes(field)
                ? common.encryptSecret(value)
                : value;
        });
        return stored;
    } catch (err) {
        throw err;
    }
};

// Reverse of encryptAccount: stored account -> plain credentials (provider
// fields only - the reference fields are never handed to a provider).
const decryptAccount = (provider, storedAccount) => {
    try {
        const fields = PROVIDER_CREDENTIAL_FIELDS[provider];
        if (!fields || !storedAccount) return null;
        const credentials = {};
        [...fields.required, ...fields.optional].forEach((field) => {
            const storedValue = storedAccount[getStoredCredentialFieldName(provider, field)];
            if (storedValue === undefined || storedValue === null || storedValue === '') return;
            credentials[field] = fields.encrypted.includes(field) ? common.decryptSecret(storedValue) : storedValue;
        });
        return credentials;
    } catch (err) {
        throw err;
    }
};

// The vendor's own decrypted account for one area + provider, or null when it
// isn't (completely) saved. Read straight from the DB - only that one
// account is fetched (projection), never the vendor's other accounts.
const fetchVendorAccount = async (vendorId, area, provider) => {
    try {
        const accountPath = `storageCredentials.${area}.${provider}`;
        const companyMaster = await CompanyMaster.findOne({ vendorId, status: 'A' })
            .select(accountPath)
            .lean();
        const storedAccount = companyMaster?.storageCredentials?.[area]?.[provider];
        if (!isStoredAccountComplete(provider, storedAccount)) return null;

        const credentials = decryptAccount(provider, storedAccount);
        return isAccountComplete(provider, credentials) ? credentials : null;
    } catch (err) {
        throw err;
    }
};

// Which provider + account a new upload in this area goes to (rules at the
// top of this file).
// Success meta: { provider, credentials, storageAccount, credentialSource }.
const resolveUploadTarget = async ({ area, vendorId, companyMasterData, websiteMasterData }) => {
    try {
        const areaConfig = AREA_CONFIG[area];
        if (!areaConfig) {
            throw new Error(`Unsupported storage area: ${area}`);
        }

        const vendorService = companyMasterData?.[areaConfig.vendorService] || null;
        const mainService = websiteMasterData?.[areaConfig.mainService] || null;
        const isEnforced = websiteMasterData?.[areaConfig.enforce] === true;
        const provider = isEnforced ? mainService : (vendorService || mainService);
        const areaTitle = getAreaTitle(area);

        if (!provider) {
            logger.logWarning('No storage provider configured', { vendorId, area });
            return common.returnResult(false, 503, `${areaTitle} uploads are not set up on this website yet. Please contact the website administrator.`);
        }

        if (provider === STORAGE_PROVIDERS.LOCAL) {
            return common.returnResult(true, 200, 'Storage account resolved', {
                provider,
                credentials: getPlatformAccount(provider),
                storageAccount: STORAGE_PROVIDERS.LOCAL,
                credentialSource: CREDENTIAL_SOURCES.PLATFORM
            });
        }

        if (!CREDENTIAL_PROVIDERS.includes(provider)) {
            logger.logWarning('Unsupported storage provider configured', { vendorId, area, provider });
            return common.returnResult(false, 503, `${areaTitle} uploads are not set up correctly. Please contact the website administrator.`);
        }

        const providerLabel = getProviderLabel(provider);

        // The vendor's own choice -> their own account, or nothing.
        if (!isEnforced && provider === vendorService) {
            const credentials = await fetchVendorAccount(vendorId, area, provider);
            if (!credentials) {
                logger.logWarning('Vendor storage account not set up', { vendorId, area, provider });
                return common.returnResult(false, 503, `Your ${providerLabel} account for ${areaConfig.label} uploads has not been set up yet. Please contact the website administrator.`);
            }
            return common.returnResult(true, 200, 'Storage account resolved', {
                provider,
                credentials,
                storageAccount: buildStorageAccountId(provider, credentials),
                credentialSource: CREDENTIAL_SOURCES.VENDOR
            });
        }

        const credentials = getPlatformAccount(provider);
        if (!credentials) {
            logger.logWarning('Platform storage account not set up in .env', { vendorId, area, provider });
            return common.returnResult(false, 503, `${providerLabel} storage for ${areaConfig.label} uploads has not been set up on this website yet. Please contact the website administrator.`);
        }
        return common.returnResult(true, 200, 'Storage account resolved', {
            provider,
            credentials,
            storageAccount: buildStorageAccountId(provider, credentials),
            credentialSource: CREDENTIAL_SOURCES.PLATFORM
        });
    } catch (err) {
        throw err;
    }
};

export default {
    isStoredAccountComplete,
    buildStorageAccountId,
    encryptAccount,
    resolveUploadTarget
};
