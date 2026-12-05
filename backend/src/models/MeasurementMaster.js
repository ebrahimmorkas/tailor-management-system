import mongoose from 'mongoose';
import { auditFields } from './common/auditFields.js';
import { recordImagesField } from './common/recordImages.js';

export const MEASUREMENT_NAME_MIN_LENGTH = 1;
export const MEASUREMENT_NAME_MAX_LENGTH = 100;
export const MEASUREMENT_CODE_MIN_LENGTH = 1;
export const MEASUREMENT_CODE_MAX_LENGTH = 20;
// Letters, numbers, - and _ (stored upper-cased).
export const MEASUREMENT_CODE_PATTERN = /^[A-Z0-9_-]+$/;
export const MEASUREMENT_DESCRIPTION_MAX_LENGTH = 250;
// CompanyMaster.numberOfMeasurementsAllowed default - also used for a
// CompanyMaster written before that field existed (field missing).
export const DEFAULT_MEASUREMENTS_ALLOWED = 10;
// CompanyMaster.imageSizeAllowedInMeasurement default, in MB.
export const DEFAULT_MEASUREMENT_IMAGE_SIZE_MB = 2;
// CompanyMaster.numberOfImagesAllowedInMeasurement default - images per record.
export const DEFAULT_MEASUREMENT_IMAGES_ALLOWED = 5;

// The measurements a vendor takes (Chest, Waist, Sleeve, ...): name, code,
// optional description.
// Images: an ordered list, the first is the main one (models/common/recordImages.js),
// at most CompanyMaster.numberOfImagesAllowedInMeasurement per record.
// Gated by the MEASUREMENT_MASTER module + isMeasurementMasterFeatureOn (see
// routes/measurementMasterRoutes.js). Limited per vendor by
// CompanyMaster.numberOfMeasurementsAllowed (active + inactive count).
const measurementMasterSchema = new mongoose.Schema({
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
        minlength: MEASUREMENT_NAME_MIN_LENGTH,
        maxlength: MEASUREMENT_NAME_MAX_LENGTH
    },
    // Lower-cased name: the case-insensitive uniqueness key and the A-Z sort
    // key. Removed on soft delete so the name can be used again.
    nameKey: {
        type: String,
        maxlength: MEASUREMENT_NAME_MAX_LENGTH
    },
    // Vendor-typed code, upper-cased (e.g. "MAK-01").
    code: {
        type: String,
        required: true,
        trim: true,
        uppercase: true,
        minlength: MEASUREMENT_CODE_MIN_LENGTH,
        maxlength: MEASUREMENT_CODE_MAX_LENGTH,
        match: [MEASUREMENT_CODE_PATTERN, 'Code can contain only letters, numbers, - and _.']
    },
    // The code's uniqueness key (same value as code). Removed on soft delete
    // so the code can be used again; the deleted record keeps its code.
    codeKey: {
        type: String,
        maxlength: MEASUREMENT_CODE_MAX_LENGTH
    },
    description: {
        type: String,
        trim: true,
        maxlength: MEASUREMENT_DESCRIPTION_MAX_LENGTH,
        default: null
    },
    // Vendor-chosen display order among this vendor's live measurements,
    // 1..n with no gaps (services/common/precedenceService.js).
    precedence: {
        type: Number,
        required: true,
        min: 1
    },

    ...recordImagesField,

    ...auditFields
}, {
    timestamps: true
});

// Unique name and code per vendor - for live records only.
measurementMasterSchema.index(
    { vendorId: 1, nameKey: 1 },
    { unique: true, partialFilterExpression: { nameKey: { $type: 'string' } } }
);
measurementMasterSchema.index(
    { vendorId: 1, codeKey: 1 },
    { unique: true, partialFilterExpression: { codeKey: { $type: 'string' } } }
);
// Listing in the vendor's order, and the precedence shifts.
measurementMasterSchema.index({ vendorId: 1, status: 1, precedence: 1 });
// Listing: newest/oldest first, recently updated.
measurementMasterSchema.index({ vendorId: 1, status: 1, createdAt: -1 });
measurementMasterSchema.index({ vendorId: 1, status: 1, updatedAt: -1 });

export default mongoose.model('MeasurementMaster', measurementMasterSchema);
