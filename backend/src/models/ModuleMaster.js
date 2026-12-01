import mongoose from 'mongoose';
import { auditFields } from './common/auditFields.js';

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

        ...auditFields
    },
    {
        timestamps: true
    }
);

export default mongoose.model('ModuleMaster', moduleMasterSchema);
