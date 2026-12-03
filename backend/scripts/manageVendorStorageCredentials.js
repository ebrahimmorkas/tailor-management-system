// Saves / shows ONE vendor's own storage accounts (Cloudinary / S3 / R2 /
// ImageKit for images, videos and files - CompanyMaster.storageCredentials),
// picked by the vendor's domain. Touches nothing but that vendor's
// storageCredentials.
//
// set:
//   1. copy seeds/storageCredentials.example.json to
//      seeds/private/storageCredentials.json (git-ignored - never commit it)
//      and keep only the areas / providers you want to set. A provider you
//      give REPLACES that provider's saved account; anything left out is kept.
//      Every account needs accountEmail (the email the provider account was
//      created with - your own reference) and may have notes.
//   2. make sure CREDENTIALS_ENCRYPTION_KEY is the SAME key the server runs
//      with - the secrets are encrypted with it.
//   3. run the script, then DELETE seeds/private/storageCredentials.json.
//   4. choose the provider for the vendor: CompanyMaster.imageService /
//      videoService / fileService.
// view: prints which account each area uses (account ids only, never a secret).
//
// Credentials are read from the DB on every upload - no restart needed.
//
//   node scripts/manageVendorStorageCredentials.js set <domain>
//   node scripts/manageVendorStorageCredentials.js view <domain>
import 'dotenv/config';
import mongoose from 'mongoose';
import Vendor from '../src/models/Vendor.js';
import CompanyMaster from '../src/models/CompanyMaster.js';
import {
    STORAGE_CREDENTIALS_FILE,
    loadStorageCredentialUpdates,
    describeStorageAccounts
} from '../src/utils/storageCredentialsFile.js';

const COMMANDS = ['set', 'view'];
// Same rule as a vendor's domain: hostname characters only.
const DOMAIN_PATTERN = /^[a-z0-9.-]{1,253}$/;

const run = async () => {
    try {
        const [command, rawDomain] = process.argv.slice(2);
        const domain = String(rawDomain || '').trim().toLowerCase();
        if (!COMMANDS.includes(command) || !DOMAIN_PATTERN.test(domain)) {
            throw new Error('Usage: node scripts/manageVendorStorageCredentials.js <set|view> <domain>');
        }

        // Validated before touching the DB, so a bad file changes nothing.
        let updates = null;
        if (command === 'set') {
            updates = loadStorageCredentialUpdates();
            if (!updates) throw new Error(`${STORAGE_CREDENTIALS_FILE} not found - nothing to save.`);
        }

        await mongoose.connect(process.env.MONGODB_URI);

        const vendor = await Vendor.findOne({ domain }).select('_id domain').lean();
        if (!vendor) throw new Error(`Vendor ${domain} not found.`);

        if (command === 'set') {
            const result = await CompanyMaster.updateOne({ vendorId: vendor._id }, { $set: updates }, { runValidators: true });
            if (result.matchedCount === 0) throw new Error(`No CompanyMaster found for ${vendor.domain} - nothing saved.`);
            process.stdout.write(`Storage accounts saved for ${vendor.domain} - delete ${STORAGE_CREDENTIALS_FILE} now.\n`);
        }

        process.stdout.write(`Storage accounts for ${vendor.domain}:\n${await describeStorageAccounts(vendor._id)}\n`);
    } catch (error) {
        process.stderr.write(`manageVendorStorageCredentials failed: ${error.message}\n`);
        process.exitCode = 1;
    } finally {
        await mongoose.connection.close();
    }
};

run();
