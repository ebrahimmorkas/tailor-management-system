import mongoose from 'mongoose';
import { auditFields } from './common/auditFields.js';
import { rollSizeField, ROLL_SIZES_HARD_MAX } from './common/rollSize.js';

// Bill number settings (used by the Customers module)
export const BILL_NUMBER_FORMATS = ['numeric', 'alphanumeric'];
export const BILL_NUMBER_GENERATION_MODES = ['auto', 'manual'];
// The range a vendor may choose min/max length from.
export const BILL_NUMBER_LENGTH_LOWER_BOUND = 1;
export const BILL_NUMBER_LENGTH_UPPER_BOUND = 20;
export const BILL_PREFIX_MAX_LENGTH = 10;
// What a vendor who never saved the settings (or has no CompanySettings
// document yet) gets - see billNumberService.resolveBillNumberSettings.
export const DEFAULT_BILL_NUMBER_SETTINGS = Object.freeze({
    format: 'numeric',
    generationMode: 'auto',
    minLength: 1,
    maxLength: 10,
    prefix: '',
    allowSpecialCharacters: false
});

// Order number settings (Orders module) - same rules as the bill number.
export const DEFAULT_ORDER_NUMBER_SETTINGS = Object.freeze({
    format: 'numeric',
    generationMode: 'auto',
    minLength: 1,
    maxLength: 10,
    prefix: '',
    allowSpecialCharacters: false
});

// The settings of a vendor's numbered records (bill numbers, order numbers -
// see services/common/sequenceNumberService.js). Changing them never
// rewrites existing numbers - they apply to new records and edited numbers.
const numberSettingsField = (defaults) => ({
    // numeric = digits only; alphanumeric = A-Z and 0-9 (and - / when
    // allowSpecialCharacters), stored upper-case.
    format: { type: String, enum: BILL_NUMBER_FORMATS, default: defaults.format },
    // auto = the server assigns the next free number; manual = the vendor types it.
    generationMode: { type: String, enum: BILL_NUMBER_GENERATION_MODES, default: defaults.generationMode },
    minLength: { type: Number, min: BILL_NUMBER_LENGTH_LOWER_BOUND, max: BILL_NUMBER_LENGTH_UPPER_BOUND, default: defaults.minLength },
    maxLength: { type: Number, min: BILL_NUMBER_LENGTH_LOWER_BOUND, max: BILL_NUMBER_LENGTH_UPPER_BOUND, default: defaults.maxLength },
    // Alphanumeric + auto only: put before the counter (TM -> TM0001).
    prefix: { type: String, uppercase: true, trim: true, maxlength: BILL_PREFIX_MAX_LENGTH, default: defaults.prefix },
    // Alphanumeric only: also allow - and / (e.g. A-102, 2025/15).
    allowSpecialCharacters: { type: Boolean, default: defaults.allowSpecialCharacters }
});

// Module display names: what a module's records are called on the vendor's
// screens (e.g. the "Embroidery" field of an order). One entry per module
// that has one:
//   field        - the CompanySettings field holding it
//   moduleCode   - ModuleMaster.code; the name can be seen / changed only
//                  while that module is assigned to the vendor and fully on
//                  (WebsiteMaster AND CompanyMaster flag)
//   defaultValue - used until the vendor saves one (and for a document
//                  written before the field existed)
export const DISPLAY_NAME_MAX_LENGTH = 50;
export const MODULE_DISPLAY_NAMES = Object.freeze([
    Object.freeze({ field: 'embroideryDisplayName', moduleCode: 'EMBROIDERY_MASTER', label: 'Embroidery display name', defaultValue: 'Embroidery' }),
    Object.freeze({ field: 'makkhiDisplayName', moduleCode: 'MAKKHI_MASTER', label: 'Makkhi display name', defaultValue: 'Makkhi' })
]);
const displayNameField = (defaultValue) => ({
    type: String,
    trim: true,
    minlength: 1,
    maxlength: DISPLAY_NAME_MAX_LENGTH,
    default: defaultValue
});

// CompanySettings: the vendor's OWN store configuration - one document per
// vendor, edited by the vendor's admin (unlike WebsiteMaster/CompanyMaster,
// which only the platform owner changes).
//
// A vendor-level on/off switch kept here sits BELOW the two masters: it can
// only turn a feature off for this vendor, never on when either master has
// it off.
const companySettingsSchema = new mongoose.Schema({
    vendorId: {
        type: mongoose.Types.ObjectId,
        ref: 'Vendor',
        required: true,
        unique: true,
        index: true
    },

    // Business
    companyName: { type: String, trim: true, default: null },
    companyLogo: {
        url: { type: String, trim: true, default: null }
    },

    // Owner / admin contact
    adminName: { type: String, trim: true, default: null },
    adminEmail: { type: String, trim: true, lowercase: true, default: null },
    adminPhoneNumber: { type: String, trim: true, default: null },
    adminWhatsappNumber: { type: String, trim: true, default: null },
    adminAddress: { type: String, trim: true, default: null },
    adminCity: { type: String, trim: true, default: null },
    adminState: { type: String, trim: true, default: null },
    adminPincode: { type: String, trim: true, default: null },

    // Shown to customers
    contactEmail: { type: String, trim: true, lowercase: true, default: null },
    contactPhoneNumber: { type: String, trim: true, default: null },
    contactAddress: { type: String, trim: true, default: null },
    whatsappNumber: { type: String, trim: true, default: null },
    instagramId: { type: String, trim: true, default: null },
    facebookId: { type: String, trim: true, default: null },

    // Policies / pages
    aboutUs: { type: String, default: null },
    privacyPolicy: { type: String, default: null },
    termsAndConditions: { type: String, default: null },

    // Bill number (Customers module). Changing these never rewrites existing
    // bill numbers - the rules apply to new customers and to edited numbers.
    billNumberSettings: numberSettingsField(DEFAULT_BILL_NUMBER_SETTINGS),

    // Order number (Orders module) - the same kind of settings as the bill
    // number. Changing them never rewrites existing order numbers.
    orderNumberSettings: numberSettingsField(DEFAULT_ORDER_NUMBER_SETTINGS),

    // Module display names (see MODULE_DISPLAY_NAMES above). Will be read by
    // the Create Order module.
    embroideryDisplayName: displayNameField('Embroidery'),
    makkhiDisplayName: displayNameField('Makkhi'),

    // The roll sizes (meters per roll) this vendor buys fabric in, e.g.
    // [30, 45, 55.5] - smallest first, no duplicates. Fabric Master stock
    // rows pick from these. Empty until the vendor adds some. Removing a size
    // leaves fabrics that already have stock of it unchanged.
    fabricRollSizes: {
        type: [rollSizeField()],
        default: [],
        validate: [
            { validator: (sizes) => sizes.length <= ROLL_SIZES_HARD_MAX, message: `At most ${ROLL_SIZES_HARD_MAX} roll sizes can be saved.` },
            { validator: (sizes) => new Set(sizes).size === sizes.length, message: 'Each roll size can be listed only once.' }
        ]
    },

    ...auditFields
}, {
    timestamps: true
});

export default mongoose.model('CompanySettings', companySettingsSchema);
