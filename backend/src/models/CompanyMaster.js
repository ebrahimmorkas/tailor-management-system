import mongoose from 'mongoose';
import { auditFields } from './common/auditFields.js';
import { DEFAULT_MEASUREMENTS_ALLOWED } from './MeasurementMaster.js';
import { DEFAULT_CUSTOMERS_ALLOWED } from './Customer.js';
import { DEFAULT_TYPES_OF_CLOTHES_ALLOWED } from './ClothType.js';
import { DEFAULT_SUB_TYPES_OF_CLOTHES_ALLOWED } from './ClothSubType.js';
import { DEFAULT_ROLES_ALLOWED } from './Role.js';
import { DEFAULT_EMBROIDERY_ALLOWED, DEFAULT_EMBROIDERY_IMAGE_SIZE_MB } from './EmbroideryMaster.js';
import { DEFAULT_MAKKHI_ALLOWED, DEFAULT_MAKKHI_IMAGE_SIZE_MB } from './MakkhiMaster.js';

// CompanyMaster: what ONE vendor has bought - one document per vendor.
//
// Holds the vendor's feature switches (each paired with the WebsiteMaster
// field of the same name - both must be on, see checkFeatureOnOrOff in
// utils/common.js), their limits (numberOfUsersAllowed, ...), and the
// modules assigned to them (assignedModules, see checkModuleAssigned).
//
// No HTTP write API: edited by the platform owner only (seeds / scripts).
// After changing it, delete the vendor's Redis key
// (redisKeys.companyMaster(vendorId)) or wait for it to expire.
const companyMasterSchema = new mongoose.Schema({
    vendorId: {
        type: mongoose.Types.ObjectId,
        ref: 'Vendor',
        required: true,
        unique: true,
        index: true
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
    // Largest file this vendor may upload, in MB.
    fileUploadSize: {
        type: Number,
        default: 5,
        min: 0
    },

    // Modules
    // Which ModuleMaster modules this vendor may use, and for how long.
    // See moduleMasterService.isAssignmentActive.
    assignedModules: {
        type: [
            {
                moduleId: {
                    type: mongoose.Schema.Types.ObjectId,
                    ref: 'ModuleMaster',
                    required: true
                },
                // When this vendor's access to the module actually begins.
                // May be in the future (e.g. access granted ahead of a
                // billing cycle).
                startDate: {
                    type: Date,
                    default: null
                },
                // null = no expiry.
                expiryDate: {
                    type: Date,
                    default: null
                },
                // When the assignment itself was made (audit timestamp) -
                // distinct from startDate, which is when access takes effect.
                assignedAt: {
                    type: Date,
                    default: null
                },
                // null while the assignment is active; set when revoked.
                revokedAt: {
                    type: Date,
                    default: null
                }
            }
        ],
        default: [],
        _id: false
    },
    // End of Modules

    // Users
    // Most user accounts this vendor may have - checked on registration.
    // null = no limit.
    numberOfUsersAllowed: {
        type: Number,
        default: null,
        min: 0
    },
    isForgotPasswordFunctionalityOn: {
        type: Boolean,
        default: false
    },
    // Off by default - a sensitive capability, opt-in per vendor.
    isPasswordChangeFeatureByAdminAllowed: {
        type: Boolean,
        default: false
    },
    isAdminAddingUserFeatureAllowed: {
        type: Boolean,
        default: false
    },
    // End of Users

    // Measurement Master
    // Off here (but on in WebsiteMaster and the module assigned) = this vendor
    // can only READ its measurements - no create / update / status / delete.
    isMeasurementMasterFeatureOn: {
        type: Boolean,
        default: false
    },
    // Most measurements (active + inactive) this vendor may have. null = no limit.
    numberOfMeasurementsAllowed: {
        type: Number,
        default: DEFAULT_MEASUREMENTS_ALLOWED,
        min: 0
    },
    // End of Measurement Master

    // Customers
    // Off here (but on in WebsiteMaster and the module assigned) = this vendor
    // can only READ its customers - no create / update / status / delete.
    isCustomersModuleFeatureOn: {
        type: Boolean,
        default: false
    },
    // Most customers (active + inactive) this vendor may have. null = no limit.
    numberOfCustomersAllowed: {
        type: Number,
        default: DEFAULT_CUSTOMERS_ALLOWED,
        min: 0
    },
    // true = the ITS number field exists for this vendor (form, list, search,
    // responses). false = it is hidden everywhere and never written.
    displayITSNumberField: {
        type: Boolean,
        default: false
    },
    // End of Customers

    // Types of Clothes
    // Off here (but on in WebsiteMaster and the module assigned) = this vendor
    // can only READ its types and sub types - no add / update / move /
    // status / delete.
    isTypesOfClothesFeatureOn: {
        type: Boolean,
        default: true
    },
    // Most types (active + inactive) this vendor may have. null = no limit.
    numberOfTypesOfClothesAllowed: {
        type: Number,
        default: DEFAULT_TYPES_OF_CLOTHES_ALLOWED,
        min: 0
    },
    // Off here = this vendor can only READ sub types (types unaffected).
    isSubTypesOfClothesFeatureOn: {
        type: Boolean,
        default: true
    },
    // Most sub types (active + inactive) PER TYPE - 5 = up to 5 under Kurta
    // and another 5 under Izar. null = no limit.
    numberOfSubTypesOfClothesAllowed: {
        type: Number,
        default: DEFAULT_SUB_TYPES_OF_CLOTHES_ALLOWED,
        min: 0
    },
    // End of Types of Clothes

    // Role Master
    // Off here (but on in WebsiteMaster and the module assigned) = this vendor
    // can only READ its roles - no create / update / delete.
    isRoleMasterFeatureOn: {
        type: Boolean,
        default: true
    },
    // Most roles (active + inactive) this vendor may have. null = no limit.
    numberOfRolesAllowed: {
        type: Number,
        default: DEFAULT_ROLES_ALLOWED,
        min: 0
    },
    // End of Role Master

    // Embroidery Master
    // Off here (but on in WebsiteMaster and the module assigned) = this vendor
    // can only READ its embroidery - no create / update / move / status / delete.
    isEmbroideryMasterFeatureOn: {
        type: Boolean,
        default: true
    },
    // Largest embroidery image this vendor may upload, in MB (used by the
    // image service).
    imageSizeAllowedInEmbroidery: {
        type: Number,
        default: DEFAULT_EMBROIDERY_IMAGE_SIZE_MB,
        min: 0
    },
    // Most embroidery records (active + inactive) this vendor may have. null = no limit.
    numberOfEmbroideryAllowed: {
        type: Number,
        default: DEFAULT_EMBROIDERY_ALLOWED,
        min: 0
    },
    // End of Embroidery Master

    // Makkhi Master
    // Off here (but on in WebsiteMaster and the module assigned) = this vendor
    // can only READ its makkhi - no create / update / move / status / delete.
    isMakkhiMasterFeatureOn: {
        type: Boolean,
        default: true
    },
    // Largest makkhi image this vendor may upload, in MB (used by the image
    // service).
    imageSizeAllowedInMakkhi: {
        type: Number,
        default: DEFAULT_MAKKHI_IMAGE_SIZE_MB,
        min: 0
    },
    // Most makkhi records (active + inactive) this vendor may have. null = no limit.
    numberOfMakkhiAllowed: {
        type: Number,
        default: DEFAULT_MAKKHI_ALLOWED,
        min: 0
    },
    // End of Makkhi Master

    ...auditFields
}, {
    timestamps: true
});

export default mongoose.model('CompanyMaster', companyMasterSchema);
