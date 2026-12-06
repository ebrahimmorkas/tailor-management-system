import mongoose from 'mongoose';
import { auditFields } from './common/auditFields.js';
import { recordImagesField } from './common/recordImages.js';
import { priceField } from './common/price.js';

export const EMBROIDERY_NAME_MIN_LENGTH = 1;
export const EMBROIDERY_NAME_MAX_LENGTH = 100;
export const EMBROIDERY_CODE_MIN_LENGTH = 1;
export const EMBROIDERY_CODE_MAX_LENGTH = 20;
// Letters, numbers, - and _ (stored upper-cased).
export const EMBROIDERY_CODE_PATTERN = /^[A-Z0-9_-]+$/;
export const EMBROIDERY_DESCRIPTION_MAX_LENGTH = 250;
// CompanyMaster.numberOfEmbroideryAllowed default - also used for a
// CompanyMaster written before that field existed (field missing).
export const DEFAULT_EMBROIDERY_ALLOWED = 10;
// CompanyMaster.imageSizeAllowedInEmbroidery default, in MB.
export const DEFAULT_EMBROIDERY_IMAGE_SIZE_MB = 2;
// CompanyMaster.numberOfImagesAllowedInEmbroidery default - images per record.
export const DEFAULT_EMBROIDERY_IMAGES_ALLOWED = 5;

// The embroidery designs a vendor offers: name, code, optional description.
// Images: an ordered list, the first is the main one (models/common/recordImages.js),
// at most CompanyMaster.numberOfImagesAllowedInEmbroidery per record.
// Gated by the EMBROIDERY_MASTER module + isEmbroideryMasterFeatureOn (see
// routes/embroideryMasterRoutes.js). Limited per vendor by
// CompanyMaster.numberOfEmbroideryAllowed (active + inactive count).
const embroideryMasterSchema = new mongoose.Schema({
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
        minlength: EMBROIDERY_NAME_MIN_LENGTH,
        maxlength: EMBROIDERY_NAME_MAX_LENGTH
    },
    // Lower-cased name: the case-insensitive uniqueness key and the A-Z sort
    // key. Removed on soft delete so the name can be used again.
    nameKey: {
        type: String,
        maxlength: EMBROIDERY_NAME_MAX_LENGTH
    },
    // Vendor-typed code, upper-cased (e.g. "EMB-01").
    code: {
        type: String,
        required: true,
        trim: true,
        uppercase: true,
        minlength: EMBROIDERY_CODE_MIN_LENGTH,
        maxlength: EMBROIDERY_CODE_MAX_LENGTH,
        match: [EMBROIDERY_CODE_PATTERN, 'Code can contain only letters, numbers, - and _.']
    },
    // The code's uniqueness key (same value as code). Removed on soft delete
    // so the code can be used again; the deleted record keeps its code.
    codeKey: {
        type: String,
        maxlength: EMBROIDERY_CODE_MAX_LENGTH
    },
    description: {
        type: String,
        trim: true,
        maxlength: EMBROIDERY_DESCRIPTION_MAX_LENGTH,
        default: null
    },
    // Vendor-chosen display order among this vendor's live embroidery,
    // 1..n with no gaps (services/common/precedenceService.js).
    precedence: {
        type: Number,
        required: true,
        min: 1
    },
    // Charge for ONE piece carrying this embroidery - added to an order's
    // calculated amount for every piece it is tagged on.
    price: priceField({ required: true }),

    ...recordImagesField,

    ...auditFields
}, {
    timestamps: true
});

// Unique name and code per vendor - for live records only.
embroideryMasterSchema.index(
    { vendorId: 1, nameKey: 1 },
    { unique: true, partialFilterExpression: { nameKey: { $type: 'string' } } }
);
embroideryMasterSchema.index(
    { vendorId: 1, codeKey: 1 },
    { unique: true, partialFilterExpression: { codeKey: { $type: 'string' } } }
);
// Listing in the vendor's order, and the precedence shifts.
embroideryMasterSchema.index({ vendorId: 1, status: 1, precedence: 1 });
// Listing: newest/oldest first, recently updated.
embroideryMasterSchema.index({ vendorId: 1, status: 1, createdAt: -1 });
embroideryMasterSchema.index({ vendorId: 1, status: 1, updatedAt: -1 });

export default mongoose.model('EmbroideryMaster', embroideryMasterSchema);
