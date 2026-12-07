import mongoose from 'mongoose';
import { auditFields } from './common/auditFields.js';

// Every operation a role (models/Role.js) can allow inside a module, in
// display order. 'view' is implied by any other one.
// The last three belong to Fabric Stock only (a module lists the ones it
// offers in availablePermissions).
export const MODULE_PERMISSIONS = ['view', 'create', 'edit', 'delete', 'changeStatus', 'reorder', 'increaseStock', 'decreaseStock', 'adjustStock'];

// The catalogue of modules (admin panel sections) the platform offers. A
// vendor can use a module only while it is assigned to them in
// CompanyMaster.assignedModules (see checkModuleAssigned).
const moduleMasterSchema = new mongoose.Schema(
    {
        moduleName: {
            type: String,
            required: true,
            trim: true,
            unique: true
        },

        shortModuleName: {
            type: String,
            required: true,
            trim: true,
            unique: true
        },

        searchKeywords: {
            type: [String],
            default: []
        },

        description: {
            type: String,
            trim: true,
            default: null
        },

        precedence: {
            type: Number,
            required: true,
            default: 0
        },
        // Core module every vendor gets; never gated by a feature flag.
        isSystemModule: {
            type: Boolean,
            default: false
        },
        // Stable identifier used to look up this module from route middleware
        // (see checkModuleAssigned) - unlike moduleName/shortModuleName, this
        // is never meant to be edited once other code starts referencing it.
        code: {
            type: String,
            required: true,
            trim: true,
            uppercase: true,
            unique: true,
            match: [/^[A-Z0-9_]+$/, 'Module code must contain only uppercase letters, numbers, and underscores.']
        },

        // Which MODULE_PERMISSIONS make sense for this module (e.g. Company
        // Settings: view + edit). Empty = the module cannot be put in a role
        // (e.g. Dashboard - every user has their own).
        availablePermissions: {
            type: [{ type: String, enum: MODULE_PERMISSIONS }],
            default: []
        },

        ...auditFields
    },
    {
        timestamps: true
    }
);

export default mongoose.model('ModuleMaster', moduleMasterSchema);
