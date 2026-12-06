import mongoose from 'mongoose';
import { auditFields } from './common/auditFields.js';
import { recordImagesField } from './common/recordImages.js';
import { priceField } from './common/price.js';

export const MAKKHI_NAME_MIN_LENGTH = 1;
export const MAKKHI_NAME_MAX_LENGTH = 100;
export const MAKKHI_CODE_MIN_LENGTH = 1;
export const MAKKHI_CODE_MAX_LENGTH = 20;
// Letters, numbers, - and _ (stored upper-cased).
export const MAKKHI_CODE_PATTERN = /^[A-Z0-9_-]+$/;
export const MAKKHI_DESCRIPTION_MAX_LENGTH = 250;
// CompanyMaster.numberOfMakkhiAllowed default - also used for a
// CompanyMaster written before that field existed (field missing).
export const DEFAULT_MAKKHI_ALLOWED = 10;
// CompanyMaster.imageSizeAllowedInMakkhi default, in MB.
export const DEFAULT_MAKKHI_IMAGE_SIZE_MB = 2;
// CompanyMaster.numberOfImagesAllowedInMakkhi default - images per record.
export const DEFAULT_MAKKHI_IMAGES_ALLOWED = 5;

// The makkhi designs a vendor offers: name, code, optional description.
// Images: an ordered list, the first is the main one (models/common/recordImages.js),
// at most CompanyMaster.numberOfImagesAllowedInMakkhi per record.
// Gated by the MAKKHI_MASTER module + isMakkhiMasterFeatureOn (see
// routes/makkhiMasterRoutes.js). Limited per vendor by
// CompanyMaster.numberOfMakkhiAllowed (active + inactive count).
const makkhiMasterSchema = new mongoose.Schema({
    vendorId: {
        type: mongoose.Types.ObjectId,
        ref: 'Vendor',
        required: true,
        index: true
    },
    // As the vendor typed it (sanitized by the Joi schema).
    name: {
        type: String,
        required: true,
        trim: true,
        minlength: MAKKHI_NAME_MIN_LENGTH,
        maxlength: MAKKHI_NAME_MAX_LENGTH
    },
    // Lower-cased name: the case-insensitive uniqueness key and the A-Z sort
    // key. Removed on soft delete so the name can be used again.
    nameKey: {
        type: String,
        maxlength: MAKKHI_NAME_MAX_LENGTH
    },
    // Vendor-typed code, upper-cased (e.g. "MAK-01").
    code: {
        type: String,
        required: true,
        trim: true,
        uppercase: true,
        minlength: MAKKHI_CODE_MIN_LENGTH,
        maxlength: MAKKHI_CODE_MAX_LENGTH,
        match: [MAKKHI_CODE_PATTERN, 'Code can contain only letters, numbers, - and _.']
    },
    // The code's uniqueness key (same value as code). Removed on soft delete
    // so the code can be used again; the deleted record keeps its code.
    codeKey: {
        type: String,
        maxlength: MAKKHI_CODE_MAX_LENGTH
    },
    description: {
        type: String,
        trim: true,
        maxlength: MAKKHI_DESCRIPTION_MAX_LENGTH,
        default: null
    },
    // Vendor-chosen display order among this vendor's live makkhi,
    // 1..n with no gaps (services/common/precedenceService.js).
    precedence: {
        type: Number,
        required: true,
        min: 1
    },
    // Charge for ONE piece carrying this makkhi - added to an order's
    // calculated amount for every piece it is tagged on.
    price: priceField({ required: true }),

    ...recordImagesField,

    ...auditFields
}, {
    timestamps: true
});

// Unique name and code per vendor - for live records only.
makkhiMasterSchema.index(
    { vendorId: 1, nameKey: 1 },
    { unique: true, partialFilterExpression: { nameKey: { $type: 'string' } } }
);
makkhiMasterSchema.index(
    { vendorId: 1, codeKey: 1 },
    { unique: true, partialFilterExpression: { codeKey: { $type: 'string' } } }
);
// Listing in the vendor's order, and the precedence shifts.
makkhiMasterSchema.index({ vendorId: 1, status: 1, precedence: 1 });
// Listing: newest/oldest first, recently updated.
makkhiMasterSchema.index({ vendorId: 1, status: 1, createdAt: -1 });
makkhiMasterSchema.index({ vendorId: 1, status: 1, updatedAt: -1 });

export default mongoose.model('MakkhiMaster', makkhiMasterSchema);
