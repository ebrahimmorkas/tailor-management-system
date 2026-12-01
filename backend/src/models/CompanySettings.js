import mongoose from 'mongoose';
import { auditFields } from './common/auditFields.js';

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

    ...auditFields
}, {
    timestamps: true
});

export default mongoose.model('CompanySettings', companySettingsSchema);
