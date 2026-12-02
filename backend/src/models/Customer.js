import mongoose from 'mongoose';
import { auditFields } from './common/auditFields.js';
import { BILL_NUMBER_LENGTH_UPPER_BOUND } from './CompanySettings.js';

export const CUSTOMER_NAME_MAX_LENGTH = 100;
export const CUSTOMER_EMAIL_MAX_LENGTH = 254;
export const CUSTOMER_ADDRESS_MAX_LENGTH = 500;
export const CUSTOMER_PHONE_LENGTH = 10;
export const CUSTOMER_ITS_LENGTH = 8;
// CompanyMaster.numberOfCustomersAllowed default (null = unlimited) - also
// used for a CompanyMaster written before that field existed.
export const DEFAULT_CUSTOMERS_ALLOWED = null;

// English letters, single spaces and dots (initials): "M. Hussain", "A.K. Shah".
export const CUSTOMER_NAME_PATTERN = /^[A-Za-z]+(?:\.? ?[A-Za-z]+)*\.?$/;
// Indian mobile number: 10 digits, starting 6-9.
export const INDIAN_MOBILE_PATTERN = /^[6-9]\d{9}$/;
// ITS number: exactly 8 digits, no leading zero.
export const ITS_NUMBER_PATTERN = /^[1-9]\d{7}$/;

// A vendor's customers. Only billNumber is required - every other field is
// optional (back-data entry). Gated by the CUSTOMERS module +
// isCustomersModuleFeatureOn (see routes/customerRoutes.js) and limited by
// CompanyMaster.numberOfCustomersAllowed (active + inactive count).
const customerSchema = new mongoose.Schema({
    vendorId: {
        type: mongoose.Types.ObjectId,
        ref: 'Vendor',
        required: true,
        index: true
    },

    name: {
        type: String,
        trim: true,
        maxlength: CUSTOMER_NAME_MAX_LENGTH,
        match: CUSTOMER_NAME_PATTERN,
        default: null
    },
    // Lower-cased name: the case-insensitive search and A-Z sort key.
    nameKey: {
        type: String,
        maxlength: CUSTOMER_NAME_MAX_LENGTH,
        default: null
    },

    // Not unique: family members share a number (a child has none of their own).
    phoneNumber: {
        type: String,
        match: INDIAN_MOBILE_PATTERN,
        default: null
    },
    whatsappNumber: {
        type: String,
        match: INDIAN_MOBILE_PATTERN,
        default: null
    },
    // The form's "WhatsApp number is the same as phone number" checkbox. When
    // true the server always copies phoneNumber into whatsappNumber.
    isWhatsappSameAsPhone: {
        type: Boolean,
        default: false
    },

    email: {
        type: String,
        trim: true,
        lowercase: true,
        maxlength: CUSTOMER_EMAIL_MAX_LENGTH,
        default: null
    },

    // Only used when CompanyMaster.displayITSNumberField is on.
    itsNumber: {
        type: String,
        match: ITS_NUMBER_PATTERN,
        default: null
    },
    // Copy of itsNumber for LIVE customers only - the unique key. Removed on
    // soft delete so the partial unique index below frees the ITS number.
    itsKey: {
        type: String
    },

    // Free text, line breaks kept.
    address: {
        type: String,
        maxlength: CUSTOMER_ADDRESS_MAX_LENGTH,
        default: null
    },

    // Unique per vendor across EVERY status: a deleted customer's bill number
    // can never be reused. Editing a bill number frees the old one.
    billNumber: {
        type: String,
        required: true,
        uppercase: true,
        trim: true,
        maxlength: BILL_NUMBER_LENGTH_UPPER_BOUND
    },

    ...auditFields
}, {
    timestamps: true
});

customerSchema.index({ vendorId: 1, billNumber: 1 }, { unique: true });
customerSchema.index(
    { vendorId: 1, itsKey: 1 },
    { unique: true, partialFilterExpression: { itsKey: { $type: 'string' } } }
);
// "Starts with" search per field (anchored, case-matched regex uses these) and
// the A-Z sort.
customerSchema.index({ vendorId: 1, nameKey: 1 });
customerSchema.index({ vendorId: 1, phoneNumber: 1 });
customerSchema.index({ vendorId: 1, whatsappNumber: 1 });
customerSchema.index({ vendorId: 1, email: 1 });
// Listing: newest/oldest first, recently updated - always scoped by vendor + status.
customerSchema.index({ vendorId: 1, status: 1, createdAt: -1 });
customerSchema.index({ vendorId: 1, status: 1, updatedAt: -1 });

export default mongoose.model('Customer', customerSchema);
