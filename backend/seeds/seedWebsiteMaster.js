import WebsiteMaster from '../src/models/WebsiteMaster.js';
import redisKeys from '../src/utils/redisKeys.js';
import { runSeed } from './seedUtils.js';
import { STORAGE_AREAS, STORAGE_PROVIDERS, DEFAULT_ALLOWED_FORMATS } from '../src/constants/storageConstants.js';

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
    isMakkhiMasterFeatureOn: true,

    // Fabric Master
    isFabricMasterFeatureOn: true,

    // Flow Master
    isFlowMasterFeatureOn: true,

    // Work Master
    isWorkMasterFeatureOn: true,

    // Orders
    isOrderFeatureOn: true,

    // Customer Measurements
    isCustomerMeasurementsFeatureOn: true,
    isMultipleMeasurementProfilesOn: true,
    isAuditTrailFeatureOn: true,

    // Storage: every vendor without a provider of their own uses this
    // server's disk until a cloud account is set up in .env.
    mainImageService: STORAGE_PROVIDERS.LOCAL,
    enforceMainImageService: false,
    mainVideoService: STORAGE_PROVIDERS.LOCAL,
    enforceMainVideoService: false,
    mainFileService: STORAGE_PROVIDERS.LOCAL,
    enforceMainFileService: false,
    allowedImagesFormat: [...DEFAULT_ALLOWED_FORMATS[STORAGE_AREAS.IMAGE]],
    allowedVideosFormat: [...DEFAULT_ALLOWED_FORMATS[STORAGE_AREAS.VIDEO]],
    allowedFilesFormat: [...DEFAULT_ALLOWED_FORMATS[STORAGE_AREAS.FILE]]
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
