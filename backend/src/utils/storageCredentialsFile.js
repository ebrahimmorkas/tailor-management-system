import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import CompanyMaster from '../models/CompanyMaster.js';
import storageCredentialsService from '../services/storageCredentialsService.js';
import { storageCredentialsSchema } from '../middlewares/validations/storageCredentialsValidations.js';
import { AREA_CONFIG, CREDENTIAL_PROVIDERS } from '../constants/storageConstants.js';

// Used by scripts/manageVendorStorageCredentials.js - the ONLY way a vendor's
// storage accounts (CompanyMaster.storageCredentials) are written.

const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

// Git-ignored. Delete it once the accounts are saved.
export const STORAGE_CREDENTIALS_FILE = path.join(backendRoot, 'seeds', 'private', 'storageCredentials.json');

// Reads, validates and encrypts the credentials file. Returns the $set
// entries ({ 'storageCredentials.image.cloudinary': {...} }), or null when
// the file does not exist. Throws with every problem listed when it is invalid.
export const loadStorageCredentialUpdates = (filePath = STORAGE_CREDENTIALS_FILE) => {
    try {
        if (!fs.existsSync(filePath)) return null;

        let parsed;
        try {
            parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        } catch {
            throw new Error(`${filePath} is not valid JSON.`);
        }

        const { error, value } = storageCredentialsSchema.validate(parsed, {
            abortEarly: false,
            errors: { wrap: { label: false } }
        });
        if (error) {
            const details = error.details.map((detail) => `  - ${detail.path.join('.')}: ${detail.message.replace(/"/g, '')}`).join('\n');
            throw new Error(`Invalid storage credentials in ${filePath}:\n${details}`);
        }

        // Encrypting checks CREDENTIALS_ENCRYPTION_KEY too (common.encryptSecret).
        const updates = {};
        Object.keys(value).forEach((area) => {
            Object.keys(value[area]).forEach((provider) => {
                updates[`storageCredentials.${area}.${provider}`] = storageCredentialsService.encryptAccount(provider, value[area][provider]);
            });
        });
        return updates;
    } catch (err) {
        throw err;
    }
};

// Which account each area of this vendor will use - account id, the
// reference accountEmail / notes, never a secret - with a warning for every
// area whose chosen provider has no complete account yet.
export const describeStorageAccounts = async (vendorId) => {
    try {
        const saved = await CompanyMaster.findOne({ vendorId })
            .select('+storageCredentials imageService videoService fileService')
            .lean();
        if (!saved) return '  no CompanyMaster for this vendor';

        const credentials = saved.storageCredentials || {};
        const lines = [];

        Object.keys(AREA_CONFIG).forEach((area) => {
            const service = saved[AREA_CONFIG[area].vendorService];
            if (!service) {
                lines.push(`  ${area}: not chosen -> the website's ${AREA_CONFIG[area].mainService} with the website's own .env account`);
                return;
            }
            if (!CREDENTIAL_PROVIDERS.includes(service)) {
                lines.push(`  ${area}: ${service} (no account needed)`);
                return;
            }

            const stored = credentials[area]?.[service];
            if (!storageCredentialsService.isStoredAccountComplete(service, stored)) {
                lines.push(`  ${area}: ${service} -> WARNING: no account saved, ${area} uploads will be refused`);
                return;
            }
            lines.push(`  ${area}: ${service} -> ${storageCredentialsService.buildStorageAccountId(service, stored)}`);
            lines.push(`      account email: ${stored.accountEmail || 'NOT RECORDED'}`);
            if (stored.notes) lines.push(`      notes: ${stored.notes.replace(/\s*\n\s*/g, ' / ')}`);
        });

        lines.push('  (if WebsiteMaster.enforceMain<Area>Service is on, that area uses the website\'s provider and account instead)');
        return lines.join('\n');
    } catch (err) {
        throw err;
    }
};
