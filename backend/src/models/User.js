import mongoose from 'mongoose';
import { auditFields } from './common/auditFields.js';

// Every person who can sign in to a vendor's site - the vendor's admins and
// their customers. Usernames, emails and phone numbers are unique PER VENDOR
// (the same person may hold accounts on two different vendors' sites).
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
        minlength: 2,
        maxlength: 50
    },
    username: {
        type: String,
        required: true,
        trim: true,
        lowercase: true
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
        trim: true
    },
    // user = customer, owner = the vendor's admin panel user.
    role: {
        type: String,
        enum: ['user', 'owner'],
        default: 'user',
        required: true
    },
    // The vendor's Role Master role (models/Role.js) that decides which
    // modules / operations this user may use. null = no role.
    roleId: {
        type: mongoose.Types.ObjectId,
        ref: 'Role',
        default: null
    },
    // When the user last signed in, signed up, or came back with a still
    // logged-in session (authService.refreshAccessToken, at most once per
    // LAST_LOGIN_TOUCH_INTERVAL_MS). null = never logged in.
    lastLoginAt: {
        type: Date,
        default: null
    },

    ...auditFields
}, {
    timestamps: true
});

userSchema.index({ vendorId: 1, username: 1 }, { unique: true });
// "Which users have this role" (Role Master). Sparse: users without a role
// cost no index space.
userSchema.index({ vendorId: 1, roleId: 1 }, { partialFilterExpression: { roleId: { $type: 'objectId' } } });
userSchema.index({ vendorId: 1, email: 1 }, { unique: true });
userSchema.index({ vendorId: 1, phone_no: 1 }, { unique: true });
userSchema.index(
    { vendorId: 1, whatsapp_no: 1 },
    {
        unique: true,
        partialFilterExpression: { whatsapp_no: { $exists: true, $type: 'string' } }
    }
);

export default mongoose.model('User', userSchema);
