import mongoose from 'mongoose';
import { auditFields } from './common/auditFields.js';

export const DESIGNATION_NAME_MIN_LENGTH = 1;
export const DESIGNATION_NAME_MAX_LENGTH = 100;
export const DESIGNATION_CODE_MIN_LENGTH = 1;
export const DESIGNATION_CODE_MAX_LENGTH = 20;
// Letters, numbers, - and _ (stored upper-cased).
export const DESIGNATION_CODE_PATTERN = /^[A-Z0-9_-]+$/;
export const DESIGNATION_DESCRIPTION_MAX_LENGTH = 250;
// CompanyMaster.numberOfDesignationAllowed has NO model default (the platform
// owner sets it per vendor). A CompanyMaster without the field = 0: no
// designation can be created.
export const DESIGNATION_LIMIT_WHEN_MISSING = 0;

// The designations (job titles) of a vendor's staff: Master Tailor, Cutter,
// Karigar, ... A staff user can hold any number of them (User.designationIds).
// A designation is only a label - it never gives or takes permissions.
//
// Gated by the DESIGNATION_MASTER module + isDesignationMasterFeatureOn (see
// routes/designationMasterRoutes.js). Limited per vendor by
// CompanyMaster.numberOfDesignationAllowed (active + inactive count).
const designationMasterSchema = new mongoose.Schema({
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
        minlength: DESIGNATION_NAME_MIN_LENGTH,
        maxlength: DESIGNATION_NAME_MAX_LENGTH
    },
    // Lower-cased name: the case-insensitive uniqueness key and the A-Z sort
    // key. Removed on soft delete so the name can be used again.
    nameKey: {
        type: String,
        maxlength: DESIGNATION_NAME_MAX_LENGTH
    },
    // Vendor-typed code, upper-cased (e.g. "MT-01").
    code: {
        type: String,
        required: true,
        trim: true,
        uppercase: true,
        minlength: DESIGNATION_CODE_MIN_LENGTH,
        maxlength: DESIGNATION_CODE_MAX_LENGTH,
        match: [DESIGNATION_CODE_PATTERN, 'Code can contain only letters, numbers, - and _.']
    },
    // The code's uniqueness key (same value as code). Removed on soft delete
    // so the code can be used again; the deleted record keeps its code.
    codeKey: {
        type: String,
        maxlength: DESIGNATION_CODE_MAX_LENGTH
    },
    description: {
        type: String,
        trim: true,
        maxlength: DESIGNATION_DESCRIPTION_MAX_LENGTH,
        default: null
    },
    // Vendor-chosen display order among this vendor's live designations,
    // 1..n with no gaps (services/common/precedenceService.js).
    precedence: {
        type: Number,
        required: true,
        min: 1
    },

    ...auditFields
}, {
    timestamps: true
});

// Unique name and code per vendor - for live records only.
designationMasterSchema.index(
    { vendorId: 1, nameKey: 1 },
    { unique: true, partialFilterExpression: { nameKey: { $type: 'string' } } }
);
designationMasterSchema.index(
    { vendorId: 1, codeKey: 1 },
    { unique: true, partialFilterExpression: { codeKey: { $type: 'string' } } }
);
// Listing in the vendor's order, and the precedence shifts.
designationMasterSchema.index({ vendorId: 1, status: 1, precedence: 1 });
// Listing: newest/oldest first, recently updated.
designationMasterSchema.index({ vendorId: 1, status: 1, createdAt: -1 });
designationMasterSchema.index({ vendorId: 1, status: 1, updatedAt: -1 });

export default mongoose.model('DesignationMaster', designationMasterSchema);
