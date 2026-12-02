import mongoose from 'mongoose';
import { auditFields } from './common/auditFields.js';

export const MEASUREMENT_NAME_MIN_LENGTH = 1;
export const MEASUREMENT_NAME_MAX_LENGTH = 100;
// CompanyMaster.numberOfMeasurementsAllowed default - also used for a
// CompanyMaster written before that field existed (field missing).
export const DEFAULT_MEASUREMENTS_ALLOWED = 10;

// The names of the measurements a vendor takes (Chest, Waist, Sleeve, ...).
// Gated by the MEASUREMENT_MASTER module + isMeasurementMasterFeatureOn
// (see routes/measurementMasterRoutes.js). Limited per vendor by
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
    // key. Removed when the record is soft-deleted, so the partial unique
    // index below stops covering it and the same name can be created again.
    nameKey: {
        type: String,
        maxlength: MEASUREMENT_NAME_MAX_LENGTH
    },
    // Vendor-chosen display order among this vendor's live measurements,
    // 1..n with no gaps (services/common/precedenceService.js). Records saved
    // before this field existed are numbered by
    // migrations/backfillPrecedence.js.
    precedence: {
        type: Number,
        required: true,
        min: 1
    },

    ...auditFields
}, {
    timestamps: true
});

// "Chest" / "CHEST" / "cheST" are the same measurement - for live records only.
measurementMasterSchema.index(
    { vendorId: 1, nameKey: 1 },
    { unique: true, partialFilterExpression: { nameKey: { $type: 'string' } } }
);
// Listing in the vendor's order, and the precedence shifts.
measurementMasterSchema.index({ vendorId: 1, status: 1, precedence: 1 });
// Listing: newest/oldest first, recently updated - always scoped by vendor + status.
measurementMasterSchema.index({ vendorId: 1, status: 1, createdAt: -1 });
measurementMasterSchema.index({ vendorId: 1, status: 1, updatedAt: -1 });

export default mongoose.model('MeasurementMaster', measurementMasterSchema);
