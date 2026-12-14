import mongoose from 'mongoose';
import { auditFields } from './common/auditFields.js';

export const WORK_NAME_MIN_LENGTH = 1;
export const WORK_NAME_MAX_LENGTH = 100;
export const WORK_DESCRIPTION_MAX_LENGTH = 250;
// Where the work is done: in the vendor's own shop, or sent outside.
export const WORK_LOCATIONS = Object.freeze({ IN_HOUSE: 'IN_HOUSE', OUT_HOUSE: 'OUT_HOUSE' });
export const WORK_LOCATION_VALUES = Object.values(WORK_LOCATIONS);
export const DEFAULT_WORK_LOCATION = WORK_LOCATIONS.IN_HOUSE;
// CompanyMaster.numberOfWorksAllowed default - also used for a CompanyMaster
// written before that field existed (field missing).
export const DEFAULT_WORKS_ALLOWED = 10;

// The works a vendor does on a garment (Cutting, Stitching, Embroidery,
// Ironing, ...), each marked In House or Out House. Staff users are given
// any number of them (User.workIds) - labels only, they never give or take
// permissions.
//
// Gated by the WORK_MASTER module + isWorkMasterFeatureOn (see
// routes/workMasterRoutes.js). Limited per vendor by
// CompanyMaster.numberOfWorksAllowed (active + inactive count).
const workMasterSchema = new mongoose.Schema({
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
        minlength: WORK_NAME_MIN_LENGTH,
        maxlength: WORK_NAME_MAX_LENGTH
    },
    // Lower-cased name: the case-insensitive uniqueness key and the A-Z sort
    // key. Removed on soft delete so the name can be used again.
    nameKey: {
        type: String,
        maxlength: WORK_NAME_MAX_LENGTH
    },
    description: {
        type: String,
        trim: true,
        maxlength: WORK_DESCRIPTION_MAX_LENGTH,
        default: null
    },
    workLocation: {
        type: String,
        enum: WORK_LOCATION_VALUES,
        default: DEFAULT_WORK_LOCATION,
        required: true
    },
    // Vendor-chosen display order among this vendor's live works, 1..n with
    // no gaps (services/common/precedenceService.js).
    precedence: {
        type: Number,
        required: true,
        min: 1
    },

    ...auditFields
}, {
    timestamps: true
});

// Unique name per vendor - for live records only.
workMasterSchema.index(
    { vendorId: 1, nameKey: 1 },
    { unique: true, partialFilterExpression: { nameKey: { $type: 'string' } } }
);
// Listing in the vendor's order, and the precedence shifts.
workMasterSchema.index({ vendorId: 1, status: 1, precedence: 1 });
// Listing: newest/oldest first, recently updated.
workMasterSchema.index({ vendorId: 1, status: 1, createdAt: -1 });
workMasterSchema.index({ vendorId: 1, status: 1, updatedAt: -1 });

export default mongoose.model('WorkMaster', workMasterSchema);
