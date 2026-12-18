import mongoose from 'mongoose';
import { auditFields } from './common/auditFields.js';
import {
    STORAGE_AREAS,
    STORAGE_PROVIDERS,
    VALID_STORAGE_PROVIDERS,
    SUPPORTED_FORMATS,
    DEFAULT_ALLOWED_FORMATS
} from '../constants/storageConstants.js';

// WebsiteMaster: the PLATFORM-WIDE switchboard - a single document.
//
// A feature works for a vendor only when it is ON here AND ON in that
// vendor's CompanyMaster (see checkFeatureOnOrOff in utils/common.js).
// Turning a feature OFF here turns it off for EVERY vendor at once (e.g. a
// bug was found) without touching anyone's CompanyMaster - turning it back
// ON restores exactly the vendors who had it.
//
// Every feature flag here has a field of the SAME NAME in CompanyMaster.
// No HTTP write API: edited by the platform owner only (seeds / scripts).
const websiteMasterSchema = new mongoose.Schema({
    // Messages shown when a feature is refused
    temporaryFeatureOffMessage: {
        type: String,
        default: 'This feature is temporarily unavailable. Please check back later.'
    },
    featureDisabledForVendorMessage: {
        type: String,
        default: 'This feature is not enabled for your account. Please contact support.'
    },
    featureDisabledMessageForClient: {
        type: String,
        default: 'This feature is disabled for this store.'
    },

    // Email / SMS
    isSendingEmailFeatureOn: {
        type: Boolean,
        default: false
    },
    isEmailVerificationFeatureOn: {
        type: Boolean,
        default: false
    },
    isSendingSMSFeatureOn: {
        type: Boolean,
        default: false
    },
    isMobileVerificationFeatureOn: {
        type: Boolean,
        default: false
    },

    // Files
    isPDFDownloadableFeatureOn: {
        type: Boolean,
        default: true
    },

    // Users
    isForgotPasswordFunctionalityOn: {
        type: Boolean,
        default: false
    },
    isPasswordChangeFeatureByAdminAllowed: {
        type: Boolean,
        default: false
    },

    // Measurement Master
    // Off here = the module is unavailable to every vendor: no read, no write.
    isMeasurementMasterFeatureOn: {
        type: Boolean,
        default: false
    },

    // Customers
    // Off here = the Customers module is unavailable to every vendor: no read, no write.
    isCustomersModuleFeatureOn: {
        type: Boolean,
        default: false
    },

    // Types of Clothes
    // Off here = the Types of Clothes module (types AND sub types) is
    // unavailable to every vendor: no read, no write.
    isTypesOfClothesFeatureOn: {
        type: Boolean,
        default: true
    },
    // Off here = sub types are unavailable to every vendor (types still work).
    isSubTypesOfClothesFeatureOn: {
        type: Boolean,
        default: true
    },

    // Role Master
    // Off here = the Role Master module is unavailable to every vendor: no
    // read, no write. Also the write switch of the Users module (staff users
    // can be listed, but not created / changed, while it is off).
    isRoleMasterFeatureOn: {
        type: Boolean,
        default: true
    },

    // Embroidery Master
    // Off here = the Embroidery Master module is unavailable to every vendor:
    // no read, no write.
    isEmbroideryMasterFeatureOn: {
        type: Boolean,
        default: true
    },

    // Makkhi Master
    // Off here = the Makkhi Master module is unavailable to every vendor: no
    // read, no write.
    isMakkhiMasterFeatureOn: {
        type: Boolean,
        default: true
    },

    // Fabric Master
    // Off here = the Fabric Master module is unavailable to every vendor: no
    // read, no write.
    isFabricMasterFeatureOn: {
        type: Boolean,
        default: true
    },

    // Flow Master
    // Off here = the Flow Master module is unavailable to every vendor: no
    // read, no write.
    isFlowMasterFeatureOn: {
        type: Boolean,
        default: true
    },

    // Work Master
    // Off here = the Work Master module is unavailable to every vendor: no
    // read, no write.
    isWorkMasterFeatureOn: {
        type: Boolean,
        default: true
    },

    // Orders
    // No default on purpose (set by the platform owner; missing = off).
    // Off here = the Orders module is unavailable to every vendor: no read,
    // no write.
    isOrderFeatureOn: {
        type: Boolean
    },

    // Customer Measurements (saved measurement profiles per customer)
    // Off here = the module is unavailable to every vendor: no read, no
    // write, and orders neither fill from nor save to profiles. Missing = off.
    isCustomerMeasurementsFeatureOn: {
        type: Boolean
    },
    // Several named profiles (Self, Son...) for one sub type. Off here = one
    // profile per sub type for every vendor. Missing = off.
    isMultipleMeasurementProfilesOn: {
        type: Boolean
    },

    // Audit Trail - who changed what (old -> new), logins and logouts; only
    // the vendor's owner sees it. Off here = nothing recorded for any vendor
    // and the page is hidden. Missing = off.
    isAuditTrailFeatureOn: {
        type: Boolean
    },

    // Storage (images / videos / files) - see services/storageCredentialsService.js
    // main<Area>Service: the website's default provider, used (with the
    // platform's own .env account) when a vendor has chosen none, or for
    // EVERY vendor when enforceMain<Area>Service is on.
    mainImageService: {
        type: String,
        enum: VALID_STORAGE_PROVIDERS,
        default: STORAGE_PROVIDERS.LOCAL
    },
    enforceMainImageService: {
        type: Boolean,
        default: false
    },
    mainVideoService: {
        type: String,
        enum: VALID_STORAGE_PROVIDERS,
        default: STORAGE_PROVIDERS.LOCAL
    },
    enforceMainVideoService: {
        type: Boolean,
        default: false
    },
    mainFileService: {
        type: String,
        enum: VALID_STORAGE_PROVIDERS,
        default: STORAGE_PROVIDERS.LOCAL
    },
    enforceMainFileService: {
        type: Boolean,
        default: false
    },
    // Extensions (lowercase, no dot) every vendor may upload, per area. Only
    // formats in SUPPORTED_FORMATS can be listed - each needs a content check.
    allowedImagesFormat: {
        type: [{ type: String, enum: Object.keys(SUPPORTED_FORMATS[STORAGE_AREAS.IMAGE]) }],
        default: () => [...DEFAULT_ALLOWED_FORMATS[STORAGE_AREAS.IMAGE]]
    },
    allowedVideosFormat: {
        type: [{ type: String, enum: Object.keys(SUPPORTED_FORMATS[STORAGE_AREAS.VIDEO]) }],
        default: () => [...DEFAULT_ALLOWED_FORMATS[STORAGE_AREAS.VIDEO]]
    },
    allowedFilesFormat: {
        type: [{ type: String, enum: Object.keys(SUPPORTED_FORMATS[STORAGE_AREAS.FILE]) }],
        default: () => [...DEFAULT_ALLOWED_FORMATS[STORAGE_AREAS.FILE]]
    },

    ...auditFields
}, {
    timestamps: true
});

export default mongoose.model('WebsiteMaster', websiteMasterSchema);
