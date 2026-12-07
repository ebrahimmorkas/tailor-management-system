import Vendor from '../src/models/Vendor.js';
import CompanyMaster from '../src/models/CompanyMaster.js';
import CompanySettings from '../src/models/CompanySettings.js';
import ModuleMaster from '../src/models/ModuleMaster.js';
import redisKeys from '../src/utils/redisKeys.js';
import { runSeed, getArg } from './seedUtils.js';

// Creates (or updates) one vendor with its CompanyMaster and CompanySettings,
// and assigns it every active module.
//
//   node seeds/seedVendor.js --domain=localhost --email=owner@example.com --name="My Tailors"
//
// domain must be exactly the hostname requests arrive on: no "https://", no
// port, no trailing slash. For local development use "localhost" (or e.g.
// "shop1.localhost" to try a second vendor - browsers send *.localhost to
// this machine).
//
// Safe to re-run: matched by domain, updated in place (its _id never changes);
// existing module assignments are left alone, new modules are added.
const UNLIMITED = null; // number...Allowed: null = no limit

runSeed('seedVendor', async () => {
    const domain = getArg('domain', process.env.SEED_VENDOR_DOMAIN || 'localhost').toLowerCase();
    const email = getArg('email', process.env.SEED_VENDOR_EMAIL || `owner@${domain}`).toLowerCase();
    const companyName = getArg('name', 'Demo Tailors');

    const vendor = await Vendor.findOneAndUpdate(
        { domain },
        { $set: { domain, email }, $setOnInsert: { isActive: true, isDeleted: false } },
        { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
    );

    // CompanyMaster: everything this vendor has bought. The demo vendor gets
    // every feature WebsiteMaster offers.
    const companyMaster = await CompanyMaster.findOneAndUpdate(
        { vendorId: vendor._id },
        {
            $set: {
                status: 'A',
                isSendingEmailFeatureOn: true,
                isEmailVerificationFeatureOn: true,
                isSendingSMSFeatureOn: true,
                isMobileVerificationFeatureOn: true,
                isPDFDownloadableFeatureOn: true,
                fileUploadSize: 10,
                numberOfUsersAllowed: 5,
                numberOfSubModulesAllowedToAssigned: 5,
                numberOfSubModulesAllowedToAssignedAtOneTime: 5,
                isForgotPasswordFunctionalityOn: true,
                isPasswordChangeFeatureByAdminAllowed: true,
                isMeasurementMasterFeatureOn: true,
                imageSizeAllowedInMeasurement: 2,
                numberOfImagesAllowedInMeasurement: 5,
                numberOfMeasurementsAllowed: 10,
                isCustomersModuleFeatureOn: true,
                numberOfCustomersAllowed: UNLIMITED,
                displayITSNumberField: true,
                isTypesOfClothesFeatureOn: true,
                numberOfTypesOfClothesAllowed: UNLIMITED,
                isSubTypesOfClothesFeatureOn: true,
                numberOfSubTypesOfClothesAllowed: UNLIMITED,
                isRoleMasterFeatureOn: true,
                numberOfRolesAllowed: 5,
                isEmbroideryMasterFeatureOn: true,
                imageSizeAllowedInEmbroidery: 2,
                numberOfImagesAllowedInEmbroidery: 5,
                numberOfEmbroideryAllowed: 10,
                isMakkhiMasterFeatureOn: true,
                imageSizeAllowedInMakkhi: 2,
                numberOfImagesAllowedInMakkhi: 5,
                numberOfMakkhiAllowed: 10,
                isFabricMasterFeatureOn: true,
                sizeOfImagesAllowedInFabricMaster: 2,
                numberOfImagesAllowedInFabricMaster: 5,
                numberOfFabricsAllowed: 10,
                fabricLowStockThresholdMeters: 50,
                isFlowMasterFeatureOn: true,
                numberOfFlowsAllowed: 10,
                numberOfStepsAllowedInFlow: 30,
                isDesignationMasterFeatureOn: true,
                numberOfDesignationAllowed: 5,
                isOrderFeatureOn: true,
                numberOfOrdersAllowed: UNLIMITED
            }
        },
        { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
    );

    const modules = await ModuleMaster.find({ status: 'A' });
    const now = new Date();
    let added = 0;
    for (const module of modules) {
        const assigned = companyMaster.assignedModules.some(
            (entry) => entry.moduleId.toString() === module._id.toString()
        );
        if (!assigned) {
            companyMaster.assignedModules.push({
                moduleId: module._id,
                startDate: now,
                expiryDate: null,
                assignedAt: now,
                revokedAt: null
            });
            added++;
        }
    }
    if (added) await companyMaster.save();

    // CompanySettings: the vendor's own settings - only created, never
    // overwritten (the vendor edits them).
    await CompanySettings.updateOne(
        { vendorId: vendor._id },
        { $setOnInsert: { vendorId: vendor._id, companyName, adminEmail: email, status: 'A' } },
        { upsert: true }
    );

    return {
        message: `vendor ${domain} (${vendor._id}) ready - ${added} module(s) newly assigned`,
        redisKeysToClear: [
            redisKeys.companyMaster(vendor._id.toString()),
            redisKeys.companySettings(vendor._id.toString())
        ]
    };
});
