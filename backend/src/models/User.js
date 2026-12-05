import mongoose from 'mongoose';
import { auditFields } from './common/auditFields.js';
import { MODULE_PERMISSIONS } from './ModuleMaster.js';

export const USER_ROLES = ['owner', 'staff'];
// Not deleted (active or inactive) - see the unique indexes below.
export const LIVE_USER_STATUSES = ['A', 'I'];
export const USER_NAME_MIN_LENGTH = 2;
export const USER_NAME_MAX_LENGTH = 50;
// Hard caps on one user's access lists - far above any real use, they only
// stop an oversized document. The vendor's own limits (CompanyMaster) are
// checked by the Users service.
export const USER_ROLES_MAX = 50;
export const USER_EXTRA_MODULES_MAX = 50;
// Designations one user may hold. The vendor's real cap is how many
// designations it has (CompanyMaster.numberOfDesignationAllowed); this only
// stops an oversized document.
export const USER_DESIGNATIONS_MAX = 200;
// CompanyMaster defaults - also used for a CompanyMaster written before these
// fields existed (field missing).
export const DEFAULT_USERS_ALLOWED = 5;
export const DEFAULT_SUB_MODULES_ALLOWED_TO_ASSIGN = 5;
export const DEFAULT_SUB_MODULES_ALLOWED_AT_ONE_TIME = 5;

const permissionList = {
    type: [{ type: String, enum: MODULE_PERMISSIONS }],
    default: []
};

const maxEntries = (max, label) => ({
    validator: (list) => list.length <= max,
    message: `A user can have at most ${max} ${label}.`
});

// Everyone who signs in to a vendor's admin panel: the vendor's owner and
// the staff the owner creates (Users module). Emails and phone numbers are
// unique PER VENDOR (the same person may hold accounts with two vendors).
// Sign-in is with the email or the phone number.
//
// A staff user's access (see services/userAccessService.js):
//   roles              - Role Master roles, each until its own expiry date
//   revokedPermissions - permissions those roles give that this user must
//                        NOT have (no expiry - they last while the role does)
//   extraModules       - permissions given to this user directly, per module,
//                        each module until its own expiry date
// The owner always has full access; these lists stay empty for them.
const userSchema = new mongoose.Schema({
    vendorId: {
        type: mongoose.Types.ObjectId,
        ref: 'Vendor',
        required: true,
        index: true
    },
    name: {
        type: String,
        required: true,
        trim: true,
        minlength: USER_NAME_MIN_LENGTH,
        maxlength: USER_NAME_MAX_LENGTH
    },
    // bcrypt hash. Never returned by default (select: false) - queries that
    // need it (login) ask for it with .select('+password').
    password: {
        type: String,
        required: false,
        default: null,
        select: false
    },
    // --- Fields kept for future "Continue with Google" support ---
    authProvider: {
        type: String,
        enum: ['local', 'google'],
        default: 'local',
        required: true
    },
    googleId: {
        type: String,
        default: null,
        index: true,
        sparse: true
    },
    // --------------------------------------------------------------
    phone_no: {
        type: String,
        required: true,
        trim: true,
        minlength: 10,
        maxlength: 14
    },
    whatsapp_no: {
        type: String,
        required: false,
        trim: true,
        minlength: 10,
        maxlength: 14
    },
    email: {
        type: String,
        required: true,
        lowercase: true,
        trim: true,
        maxlength: 254
    },
    // owner = the vendor's own account (full access), staff = created in the
    // Users module (access from roles / extra modules).
    role: {
        type: String,
        enum: USER_ROLES,
        default: 'staff',
        required: true
    },
    roles: {
        type: [
            {
                roleId: {
                    type: mongoose.Schema.Types.ObjectId,
                    ref: 'Role',
                    required: true
                },
                // Last instant of the last day (vendor's timezone). null = never expires.
                expiryDate: {
                    type: Date,
                    default: null
                }
            }
        ],
        default: [],
        _id: false,
        validate: maxEntries(USER_ROLES_MAX, 'roles')
    },
    revokedPermissions: {
        type: [
            {
                moduleId: {
                    type: mongoose.Schema.Types.ObjectId,
                    ref: 'ModuleMaster',
                    required: true
                },
                permissions: permissionList
            }
        ],
        default: [],
        _id: false,
        validate: maxEntries(USER_EXTRA_MODULES_MAX, 'modules with removed permissions')
    },
    extraModules: {
        type: [
            {
                moduleId: {
                    type: mongoose.Schema.Types.ObjectId,
                    ref: 'ModuleMaster',
                    required: true
                },
                permissions: permissionList,
                // Last instant of the last day (vendor's timezone). null = never expires.
                expiryDate: {
                    type: Date,
                    default: null
                }
            }
        ],
        default: [],
        _id: false,
        validate: maxEntries(USER_EXTRA_MODULES_MAX, 'extra modules')
    },
    // Designation Master designations (job titles) of a staff user - labels
    // only, they give no permissions. Never set for the owner. A deleted
    // designation is pulled from here; an inactive one is kept.
    designationIds: {
        type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'DesignationMaster' }],
        default: [],
        validate: maxEntries(USER_DESIGNATIONS_MAX, 'designations')
    },
    // When the user last signed in, or came back with a still logged-in
    // session (authService.refreshAccessToken, at most once per
    // LAST_LOGIN_TOUCH_INTERVAL_MS). null = never logged in.
    lastLoginAt: {
        type: Date,
        default: null
    },

    ...auditFields
}, {
    timestamps: true
});

// Email / phone / WhatsApp are unique among the vendor's LIVE accounts only:
// a deleted account's email and phone can be used again. Queries that must
// use these indexes filter on the same { status: { $in: LIVE_USER_STATUSES } }.
const liveOnly = { status: { $in: LIVE_USER_STATUSES } };
userSchema.index({ vendorId: 1, email: 1 }, { unique: true, partialFilterExpression: liveOnly });
userSchema.index({ vendorId: 1, phone_no: 1 }, { unique: true, partialFilterExpression: liveOnly });
userSchema.index(
    { vendorId: 1, whatsapp_no: 1 },
    {
        unique: true,
        partialFilterExpression: { ...liveOnly, whatsapp_no: { $exists: true, $type: 'string' } }
    }
);
// Users list (staff of one vendor, newest first) and the staff-count limit.
userSchema.index({ vendorId: 1, role: 1, status: 1, createdAt: -1 });
// "Which users have this role" (Role Master warnings, role delete). Partial:
// users without roles cost no index space.
userSchema.index(
    { vendorId: 1, 'roles.roleId': 1 },
    { partialFilterExpression: { 'roles.0': { $exists: true } } }
);
// "Which users have this designation" (Users filter, Designation Master
// warnings, designation delete). Partial: users without one cost no index space.
userSchema.index(
    { vendorId: 1, designationIds: 1 },
    { partialFilterExpression: { 'designationIds.0': { $exists: true } } }
);

export default mongoose.model('User', userSchema);
