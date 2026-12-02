import mongoose from 'mongoose';
import { auditFields } from './common/auditFields.js';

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
    isAdminAddingUserFeatureAllowed: {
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
    // read, no write.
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

    ...auditFields
}, {
    timestamps: true
});

export default mongoose.model('WebsiteMaster', websiteMasterSchema);
