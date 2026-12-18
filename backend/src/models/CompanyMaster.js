import mongoose from 'mongoose';
import { auditFields } from './common/auditFields.js';
import { DEFAULT_MEASUREMENTS_ALLOWED, DEFAULT_MEASUREMENT_IMAGE_SIZE_MB, DEFAULT_MEASUREMENT_IMAGES_ALLOWED } from './MeasurementMaster.js';
import { DEFAULT_CUSTOMERS_ALLOWED } from './Customer.js';
import { DEFAULT_TYPES_OF_CLOTHES_ALLOWED } from './ClothType.js';
import { DEFAULT_SUB_TYPES_OF_CLOTHES_ALLOWED } from './ClothSubType.js';
import { DEFAULT_ROLES_ALLOWED } from './Role.js';
import {
    DEFAULT_USERS_ALLOWED,
    DEFAULT_SUB_MODULES_ALLOWED_TO_ASSIGN,
    DEFAULT_SUB_MODULES_ALLOWED_AT_ONE_TIME
} from './User.js';
import { DEFAULT_EMBROIDERY_ALLOWED, DEFAULT_EMBROIDERY_IMAGE_SIZE_MB, DEFAULT_EMBROIDERY_IMAGES_ALLOWED } from './EmbroideryMaster.js';
import { DEFAULT_MAKKHI_ALLOWED, DEFAULT_MAKKHI_IMAGE_SIZE_MB, DEFAULT_MAKKHI_IMAGES_ALLOWED } from './MakkhiMaster.js';
import { DEFAULT_FABRICS_ALLOWED, DEFAULT_FABRIC_IMAGE_SIZE_MB, DEFAULT_FABRIC_IMAGES_ALLOWED } from './FabricMaster.js';
import { DEFAULT_FLOWS_ALLOWED, DEFAULT_STEPS_ALLOWED_IN_FLOW, FLOW_STEPS_HARD_MAX } from './FlowMaster.js';
import { DEFAULT_WORKS_ALLOWED } from './WorkMaster.js';
import { RECORD_IMAGES_HARD_MAX } from './common/recordImages.js';
import {
    VALID_STORAGE_AREAS,
    VALID_STORAGE_PROVIDERS,
    CREDENTIAL_PROVIDERS,
    PROVIDER_CREDENTIAL_FIELDS,
    ACCOUNT_NOTES_MAX_LENGTH
} from '../constants/storageConstants.js';
import { getStoredCredentialFieldName } from '../utils/storageNaming.js';

// One saved provider account: every credential field under its stored name
// (secrets as encrypted<Field>), plus the owner's reference fields. Built
// from PROVIDER_CREDENTIAL_FIELDS so a new field needs no change here.
const buildAccountSchema = (provider) => {
    try {
        const { required, optional } = PROVIDER_CREDENTIAL_FIELDS[provider];
        const definition = {
            accountEmail: { type: String, trim: true, lowercase: true, maxlength: 254 },
            notes: { type: String, trim: true, maxlength: ACCOUNT_NOTES_MAX_LENGTH }
        };
        [...required, ...optional].forEach((field) => {
            definition[getStoredCredentialFieldName(provider, field)] = { type: String, trim: true, maxlength: 2000 };
        });
        return new mongoose.Schema(definition, { _id: false, strict: 'throw' });
    } catch (err) {
        throw err;
    }
};

// storageCredentials.<area>.<provider> - e.g. storageCredentials.image.cloudinary
const areaCredentialsSchema = new mongoose.Schema(
    Object.fromEntries(CREDENTIAL_PROVIDERS.map((provider) => [provider, { type: buildAccountSchema(provider), default: undefined }])),
    { _id: false, strict: 'throw' }
);
const storageCredentialsSchema = new mongoose.Schema(
    Object.fromEntries(VALID_STORAGE_AREAS.map((area) => [area, { type: areaCredentialsSchema, default: undefined }])),
    { _id: false, strict: 'throw' }
);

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

    // Users (staff accounts - Users module, gated by isRoleMasterFeatureOn)
    // Most staff users (active + inactive) this vendor may have. The owner is
    // never counted. null = no limit.
    numberOfUsersAllowed: {
        type: Number,
        default: DEFAULT_USERS_ALLOWED,
        min: 0
    },
    // Most staff users that may hold extra modules (permissions given
    // directly, outside a role) at the same time - 2 = two users may have
    // them, a third may not. Users whose extra modules have all expired, and
    // deleted users, are not counted. null = no limit.
    numberOfSubModulesAllowedToAssigned: {
        type: Number,
        default: DEFAULT_SUB_MODULES_ALLOWED_TO_ASSIGN,
        min: 0
    },
    // Most extra modules (not yet expired) one staff user may hold. Modules
    // that come from roles are not counted. null = no limit.
    numberOfSubModulesAllowedToAssignedAtOneTime: {
        type: Number,
        default: DEFAULT_SUB_MODULES_ALLOWED_AT_ONE_TIME,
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
    // End of Users

    // Measurement Master
    // Off here (but on in WebsiteMaster and the module assigned) = this vendor
    // can only READ its measurements - no create / update / status / delete.
    isMeasurementMasterFeatureOn: {
        type: Boolean,
        default: false
    },
    // Largest measurement image this vendor may upload, in MB (used by the
    // image service).
    imageSizeAllowedInMeasurement: {
        type: Number,
        default: DEFAULT_MEASUREMENT_IMAGE_SIZE_MB,
        min: 0
    },
    // Most images one measurement may have (0 = no images). Never above
    // RECORD_IMAGES_HARD_MAX.
    numberOfImagesAllowedInMeasurement: {
        type: Number,
        default: DEFAULT_MEASUREMENT_IMAGES_ALLOWED,
        min: 0,
        max: RECORD_IMAGES_HARD_MAX,
        validate: { validator: Number.isInteger, message: 'numberOfImagesAllowedInMeasurement must be a whole number.' }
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
    // Most images one embroidery record may have (0 = no images). Never above
    // RECORD_IMAGES_HARD_MAX.
    numberOfImagesAllowedInEmbroidery: {
        type: Number,
        default: DEFAULT_EMBROIDERY_IMAGES_ALLOWED,
        min: 0,
        max: RECORD_IMAGES_HARD_MAX,
        validate: { validator: Number.isInteger, message: 'numberOfImagesAllowedInEmbroidery must be a whole number.' }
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
    // Most images one makkhi record may have (0 = no images). Never above
    // RECORD_IMAGES_HARD_MAX.
    numberOfImagesAllowedInMakkhi: {
        type: Number,
        default: DEFAULT_MAKKHI_IMAGES_ALLOWED,
        min: 0,
        max: RECORD_IMAGES_HARD_MAX,
        validate: { validator: Number.isInteger, message: 'numberOfImagesAllowedInMakkhi must be a whole number.' }
    },
    // Most makkhi records (active + inactive) this vendor may have. null = no limit.
    numberOfMakkhiAllowed: {
        type: Number,
        default: DEFAULT_MAKKHI_ALLOWED,
        min: 0
    },
    // End of Makkhi Master

    // Fabric Master
    // Off here (but on in WebsiteMaster and the module assigned) = this vendor
    // can only READ its fabrics - no create / update / move / status / delete,
    // and its fabric roll sizes (Company Settings) can't be changed.
    isFabricMasterFeatureOn: {
        type: Boolean,
        default: true
    },
    // Largest fabric image this vendor may upload, in MB. null = no limit of
    // its own (still never above the platform's safety ceiling,
    // UNLIMITED_SIZE_CEILING_MB in constants/storageConstants.js); 0 = no
    // image uploads.
    sizeOfImagesAllowedInFabricMaster: {
        type: Number,
        default: DEFAULT_FABRIC_IMAGE_SIZE_MB,
        min: 0
    },
    // Most images one fabric may have. null = no limit of its own (still
    // never above RECORD_IMAGES_HARD_MAX); 0 = no images.
    numberOfImagesAllowedInFabricMaster: {
        type: Number,
        default: DEFAULT_FABRIC_IMAGES_ALLOWED,
        min: 0,
        max: RECORD_IMAGES_HARD_MAX,
        validate: {
            validator: (value) => value === null || Number.isInteger(value),
            message: 'numberOfImagesAllowedInFabricMaster must be a whole number.'
        }
    },
    // Most fabrics (active + inactive) this vendor may have. null = no limit.
    numberOfFabricsAllowed: {
        type: Number,
        default: DEFAULT_FABRICS_ALLOWED,
        min: 0
    },
    // Fabric Stock (same flag as Fabric Master): a fabric whose stock falls
    // below this many meters (all its rolls together) is shown as "Low
    // stock". null / 0 = no warning.
    fabricLowStockThresholdMeters: {
        type: Number,
        default: null,
        min: 0
    },
    // End of Fabric Master

    // Flow Master
    // Off here (but on in WebsiteMaster and the module assigned) = this vendor
    // can only READ its flow - no create / update / move / status / delete.
    isFlowMasterFeatureOn: {
        type: Boolean,
        default: true
    },
    // Most flows (active + inactive) this vendor may have. null = no limit.
    numberOfFlowsAllowed: {
        type: Number,
        default: DEFAULT_FLOWS_ALLOWED,
        min: 0
    },
    // Most steps one flow may have. null = up to FLOW_STEPS_HARD_MAX.
    numberOfStepsAllowedInFlow: {
        type: Number,
        default: DEFAULT_STEPS_ALLOWED_IN_FLOW,
        min: 1,
        max: FLOW_STEPS_HARD_MAX,
        validate: { validator: Number.isInteger, message: 'numberOfStepsAllowedInFlow must be a whole number.' }
    },
    // End of Flow Master

    // Work Master
    // Off here (but on in WebsiteMaster and the module assigned) = this vendor
    // can only READ its works - no create / update / move / status / delete.
    isWorkMasterFeatureOn: {
        type: Boolean,
        default: true
    },
    // Most works (active + inactive) this vendor may have. null = no limit.
    numberOfWorksAllowed: {
        type: Number,
        default: DEFAULT_WORKS_ALLOWED,
        min: 0
    },
    // End of Work Master

    // Customer Measurements
    // Off here (but on in WebsiteMaster and the module assigned) = this vendor
    // can only READ saved measurements - no changes, and orders do not save
    // to them (they still fill from them). Missing = off.
    isCustomerMeasurementsFeatureOn: {
        type: Boolean
    },
    // Several named profiles (Self, Son...) for one sub type. Off = one
    // profile per sub type (the shop makes separate bills per person
    // instead). Several measurement sets on one order are never affected.
    isMultipleMeasurementProfilesOn: {
        type: Boolean,
        default: false
    },
    // End of Customer Measurements

    // Audit Trail (paid): changes are recorded and the owner can read them
    // only when this AND WebsiteMaster's flag are on. Missing = off.
    isAuditTrailFeatureOn: {
        type: Boolean
    },
    // Days a log entry is kept before it is deleted automatically (set by the
    // platform owner - longer costs database storage). Applies to entries
    // recorded from then on.
    auditLogRetentionDays: {
        type: Number,
        default: 60,
        min: 7,
        max: 730
    },
    // End of Audit Trail

    // Orders
    // No defaults on purpose: the platform owner sets both per vendor. A
    // CompanyMaster without them = feature off and a limit of 0.
    // Off here (but on in WebsiteMaster and the module assigned) = this vendor
    // can only READ its orders - no new order (the Create Order screen is
    // refused).
    isOrderFeatureOn: {
        type: Boolean
    },
    // Most orders (active + inactive) this vendor may have. null = no limit.
    // Checked when an order is taken.
    numberOfOrdersAllowed: {
        type: Number,
        min: 0,
        validate: {
            validator: (value) => value === null || value === undefined || Number.isInteger(value),
            message: 'numberOfOrdersAllowed must be a whole number.'
        }
    },
    // Most orders this vendor may take in one calendar month (IST). Deleted
    // orders still count, so deleting one never frees a place this month.
    // null = no limit. Checked when an order is taken.
    numberOfOrdersAllowedInMonth: {
        type: Number,
        min: 0,
        validate: {
            validator: (value) => value === null || value === undefined || Number.isInteger(value),
            message: 'numberOfOrdersAllowedInMonth must be a whole number.'
        }
    },
    // End of Orders

    // Storage (images / videos / files) - see services/storageCredentialsService.js
    // <area>Service: the provider this vendor chose for that area. null = the
    // website's main<Area>Service (with the platform's account). Ignored when
    // WebsiteMaster.enforceMain<Area>Service is on.
    imageService: {
        type: String,
        enum: [...VALID_STORAGE_PROVIDERS, null],
        default: null
    },
    videoService: {
        type: String,
        enum: [...VALID_STORAGE_PROVIDERS, null],
        default: null
    },
    fileService: {
        type: String,
        enum: [...VALID_STORAGE_PROVIDERS, null],
        default: null
    },
    // The vendor's own provider accounts, per area and provider; secrets
    // encrypted. select: false - never loaded by a normal query, so it never
    // reaches the Redis cache, req.companyMasterData or a response. Read only
    // by storageCredentialsService, written only by
    // scripts/manageVendorStorageCredentials.js.
    storageCredentials: {
        type: storageCredentialsSchema,
        default: undefined,
        select: false
    },
    // End of Storage

    ...auditFields
}, {
    timestamps: true
});

export default mongoose.model('CompanyMaster', companyMasterSchema);
