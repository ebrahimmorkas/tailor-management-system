import mongoose from 'mongoose';
import { auditFields } from './common/auditFields.js';

export const FLOW_NAME_MIN_LENGTH = 1;
export const FLOW_NAME_MAX_LENGTH = 100;
export const FLOW_CODE_MIN_LENGTH = 1;
export const FLOW_CODE_MAX_LENGTH = 20;
// Letters, numbers, - and _ (stored upper-cased).
export const FLOW_CODE_PATTERN = /^[A-Z0-9_-]+$/;
export const FLOW_DESCRIPTION_MAX_LENGTH = 250;
export const FLOW_STEP_NAME_MIN_LENGTH = 1;
export const FLOW_STEP_NAME_MAX_LENGTH = 100;
// A flow needs at least this many steps.
export const FLOW_STEPS_MIN = 1;
// Absolute ceiling on steps in one flow, whatever CompanyMaster allows.
export const FLOW_STEPS_HARD_MAX = 200;
// CompanyMaster.numberOfFlowsAllowed default - also used for a CompanyMaster
// written before that field existed (field missing).
export const DEFAULT_FLOWS_ALLOWED = 10;
// CompanyMaster.numberOfStepsAllowedInFlow default (same fallback rule).
export const DEFAULT_STEPS_ALLOWED_IN_FLOW = 30;

const withinStepsHardMax = (steps) => {
    try {
        return steps.length >= FLOW_STEPS_MIN && steps.length <= FLOW_STEPS_HARD_MAX;
    } catch (err) {
        throw err;
    }
};

// One step of a flow: a Work Master work (Cutting, Stitching, ...). Its
// position is its index in Flow.steps. `name` is the work's name when the
// step was saved - kept for steps written before steps were linked to works
// (workId null: "not linked", the vendor must pick the work again) and as a
// fallback label when the work is later deleted.
const flowStepSchema = new mongoose.Schema({
    workId: {
        type: mongoose.Types.ObjectId,
        ref: 'WorkMaster',
        default: null
    },
    name: {
        type: String,
        required: true,
        trim: true,
        minlength: FLOW_STEP_NAME_MIN_LENGTH,
        maxlength: FLOW_STEP_NAME_MAX_LENGTH
    }
}, {
    _id: false
});

// A named order flow of a vendor ("Test Flow": Cutting -> Embroidery ->
// Makkhi -> Buttoning -> ...): the path a garment follows between the shops.
//
// precedence: the vendor's display order of its flows (1..n, no gaps -
// services/common/precedenceService.js).
// isDefault: at most ONE flow of a vendor (unique partial index) - always an
// active one; cleared when that flow is deactivated / deleted.
//
// Gated by the FLOW_MASTER module + isFlowMasterFeatureOn (see
// routes/flowMasterRoutes.js). Limited per vendor by
// CompanyMaster.numberOfFlowsAllowed (active + inactive count) and
// CompanyMaster.numberOfStepsAllowedInFlow (steps in one flow).
const flowMasterSchema = new mongoose.Schema({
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
        minlength: FLOW_NAME_MIN_LENGTH,
        maxlength: FLOW_NAME_MAX_LENGTH
    },
    // Lower-cased name: the case-insensitive uniqueness key and the A-Z sort
    // key. Removed on soft delete so the name can be used again.
    nameKey: {
        type: String,
        maxlength: FLOW_NAME_MAX_LENGTH
    },
    // Vendor-typed code, upper-cased (e.g. "FLW-01").
    code: {
        type: String,
        required: true,
        trim: true,
        uppercase: true,
        minlength: FLOW_CODE_MIN_LENGTH,
        maxlength: FLOW_CODE_MAX_LENGTH,
        match: [FLOW_CODE_PATTERN, 'Code can contain only letters, numbers, - and _.']
    },
    // The code's uniqueness key (same value as code). Removed on soft delete
    // so the code can be used again; the deleted record keeps its code.
    codeKey: {
        type: String,
        maxlength: FLOW_CODE_MAX_LENGTH
    },
    description: {
        type: String,
        trim: true,
        maxlength: FLOW_DESCRIPTION_MAX_LENGTH,
        default: null
    },
    // Position among this vendor's flows.
    precedence: {
        type: Number,
        required: true,
        min: 1
    },
    isDefault: {
        type: Boolean,
        default: false
    },
    // In order: steps[0] is the first step. Names unique within the flow
    // (case-insensitive - checked by the Joi schema).
    steps: {
        type: [flowStepSchema],
        default: undefined,
        required: true,
        validate: {
            validator: withinStepsHardMax,
            message: `A flow must have between ${FLOW_STEPS_MIN} and ${FLOW_STEPS_HARD_MAX} steps.`
        }
    },

    ...auditFields
}, {
    timestamps: true
});

// Unique name and code per vendor - for live records only.
flowMasterSchema.index(
    { vendorId: 1, nameKey: 1 },
    { unique: true, partialFilterExpression: { nameKey: { $type: 'string' } } }
);
flowMasterSchema.index(
    { vendorId: 1, codeKey: 1 },
    { unique: true, partialFilterExpression: { codeKey: { $type: 'string' } } }
);
// One default flow per vendor.
flowMasterSchema.index(
    { vendorId: 1 },
    { unique: true, partialFilterExpression: { isDefault: true }, name: 'vendorId_1_default_flow' }
);
// "Which flows use this work" (Work Master delete / warnings).
flowMasterSchema.index(
    { vendorId: 1, 'steps.workId': 1 },
    { partialFilterExpression: { 'steps.workId': { $type: 'objectId' } } }
);
// Listing in the vendor's order, and the precedence shifts.
flowMasterSchema.index({ vendorId: 1, status: 1, precedence: 1 });
// Listing: newest/oldest first, recently updated.
flowMasterSchema.index({ vendorId: 1, status: 1, createdAt: -1 });
flowMasterSchema.index({ vendorId: 1, status: 1, updatedAt: -1 });

export default mongoose.model('FlowMaster', flowMasterSchema);
