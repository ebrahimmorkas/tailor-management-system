import mongoose from 'mongoose';
import { auditFields } from './common/auditFields.js';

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
    billNumberSettings: {
        // numeric = digits only; alphanumeric = A-Z and 0-9 (and - / when
        // allowSpecialCharacters), stored upper-case.
        format: {
            type: String,
            enum: BILL_NUMBER_FORMATS,
            default: DEFAULT_BILL_NUMBER_SETTINGS.format
        },
        // auto = the server assigns the next free number; manual = the vendor types it.
        generationMode: {
            type: String,
            enum: BILL_NUMBER_GENERATION_MODES,
            default: DEFAULT_BILL_NUMBER_SETTINGS.generationMode
        },
        minLength: {
            type: Number,
            min: BILL_NUMBER_LENGTH_LOWER_BOUND,
            max: BILL_NUMBER_LENGTH_UPPER_BOUND,
            default: DEFAULT_BILL_NUMBER_SETTINGS.minLength
        },
        maxLength: {
            type: Number,
            min: BILL_NUMBER_LENGTH_LOWER_BOUND,
            max: BILL_NUMBER_LENGTH_UPPER_BOUND,
            default: DEFAULT_BILL_NUMBER_SETTINGS.maxLength
        },
        // Alphanumeric + auto only: put before the counter (TM -> TM0001).
        prefix: {
            type: String,
            uppercase: true,
            trim: true,
            maxlength: BILL_PREFIX_MAX_LENGTH,
            default: DEFAULT_BILL_NUMBER_SETTINGS.prefix
        },
        // Alphanumeric only: also allow - and / (e.g. A-102, 2025/15).
        allowSpecialCharacters: {
            type: Boolean,
            default: DEFAULT_BILL_NUMBER_SETTINGS.allowSpecialCharacters
        }
    },

    ...auditFields
}, {
    timestamps: true
});

export default mongoose.model('CompanySettings', companySettingsSchema);
