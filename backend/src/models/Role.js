import mongoose from 'mongoose';
import { auditFields } from './common/auditFields.js';
import { MODULE_PERMISSIONS } from './ModuleMaster.js';

export const ROLE_NAME_MIN_LENGTH = 2;
export const ROLE_NAME_MAX_LENGTH = 50;
export const ROLE_DESCRIPTION_MAX_LENGTH = 250;
// Hard cap on modules in one role - far above the size of the module
// catalogue, it only stops an oversized document.
export const ROLE_MODULES_MAX = 50;
// CompanyMaster.numberOfRolesAllowed default - also used for a CompanyMaster
// written before that field existed (field missing).
export const DEFAULT_ROLES_ALLOWED = 5;

// A role a vendor builds for its staff: a name plus, per module, the
// operations allowed in it (MODULE_PERMISSIONS). Users get roles through
// User.roles (Users module), each with its own expiry date. A role may have no modules yet - they can be
// added later.
//
// Gated by the ROLE_MASTER module + isRoleMasterFeatureOn (see
// routes/roleMasterRoutes.js). Limited per vendor by
// CompanyMaster.numberOfRolesAllowed (active + inactive count).
const roleSchema = new mongoose.Schema({
    vendorId: {
        type: mongoose.Types.ObjectId,
        ref: 'Vendor',
        required: true,
        index: true
    },
    // As the vendor typed it (sanitized by the Joi schema).
    roleName: {
        type: String,
        required: true,
        trim: true,
        minlength: ROLE_NAME_MIN_LENGTH,
        maxlength: ROLE_NAME_MAX_LENGTH
    },
    // Lower-cased roleName: the case-insensitive uniqueness key and the A-Z
    // sort key. Removed on soft delete so the name can be used again.
    roleNameKey: {
        type: String,
        maxlength: ROLE_NAME_MAX_LENGTH
    },
    description: {
        type: String,
        trim: true,
        maxlength: ROLE_DESCRIPTION_MAX_LENGTH,
        default: null
    },
    // Stored by moduleId (like CompanyMaster.assignedModules). A module that
    // is later revoked / expired for the vendor stays here but is ignored.
    modules: {
        type: [
            {
                moduleId: {
                    type: mongoose.Schema.Types.ObjectId,
                    ref: 'ModuleMaster',
                    required: true
                },
                permissions: {
                    type: [{ type: String, enum: MODULE_PERMISSIONS }],
                    default: []
                }
            }
        ],
        default: [],
        _id: false,
        validate: {
            validator: (modules) => modules.length <= ROLE_MODULES_MAX,
            message: `A role can have at most ${ROLE_MODULES_MAX} modules.`
        }
    },

    ...auditFields
}, {
    timestamps: true
});

// "Cutter" / "CUTTER" are the same role - for live records only.
roleSchema.index(
    { vendorId: 1, roleNameKey: 1 },
    { unique: true, partialFilterExpression: { roleNameKey: { $type: 'string' } } }
);
// No separate listing indexes: a vendor has at most numberOfRolesAllowed
// roles, so the vendorId index narrows a listing to a handful of documents
// and sorting them is free - extra indexes would only cost RAM and disk.

export default mongoose.model('Role', roleSchema);
