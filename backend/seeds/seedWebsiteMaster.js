import WebsiteMaster from '../src/models/WebsiteMaster.js';
import redisKeys from '../src/utils/redisKeys.js';
import { runSeed } from './seedUtils.js';

// WebsiteMaster is the platform-wide switchboard: a feature works for a vendor
// only when it is on here AND in that vendor's CompanyMaster. Every built
// feature is switched on here, so each vendor's CompanyMaster alone decides
// what that vendor gets.
//
// Switched off: email / SMS / verification / forgot password - not built yet.
//
// Safe to re-run: there is a single WebsiteMaster document, updated in place.
const WEBSITE_MASTER = {
    status: 'A',

    // Messages
    temporaryFeatureOffMessage: 'This feature is temporarily unavailable. Please check back later.',
    featureDisabledForVendorMessage: 'This feature is not enabled for your account. Please contact support.',
    featureDisabledMessageForClient: 'This feature is disabled for this store.',

    // Email / SMS
    isSendingEmailFeatureOn: false,
    isEmailVerificationFeatureOn: false,
    isSendingSMSFeatureOn: false,
    isMobileVerificationFeatureOn: false,

    // Files
    isPDFDownloadableFeatureOn: true,

    // Users
    isForgotPasswordFunctionalityOn: false,
    isPasswordChangeFeatureByAdminAllowed: true,
    isAdminAddingUserFeatureAllowed: true,

    // Measurement Master
    isMeasurementMasterFeatureOn: true,

    // Customers
    isCustomersModuleFeatureOn: true,

    // Types of Clothes
    isTypesOfClothesFeatureOn: true,
    isSubTypesOfClothesFeatureOn: true,

    // Role Master
    isRoleMasterFeatureOn: true,

    // Embroidery Master
    isEmbroideryMasterFeatureOn: true,

    // Makkhi Master
    isMakkhiMasterFeatureOn: true
};

runSeed('seedWebsiteMaster', async () => {
    const existing = await WebsiteMaster.findOne();
    if (existing) {
        await WebsiteMaster.updateOne({ _id: existing._id }, { $set: WEBSITE_MASTER });
    } else {
        await WebsiteMaster.create(WEBSITE_MASTER);
    }
    return {
        message: existing ? 'updated' : 'created',
        redisKeysToClear: [redisKeys.websiteMaster()]
    };
});
