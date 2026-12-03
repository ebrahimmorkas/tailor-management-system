import mongoose from 'mongoose';
import { auditFields } from './common/auditFields.js';
import {
    VALID_STORAGE_AREAS,
    VALID_STORAGE_PROVIDERS,
    ORIGINAL_NAME_MAX_LENGTH
} from '../constants/storageConstants.js';

// One document per uploaded image / video / file, whichever provider holds
// it. A module (e.g. Embroidery) keeps this document's _id (and url) on its
// own record.
//
// Deleting or replacing a file only marks its StorageAsset 'D' - the file
// itself stays at the provider. provider + key + storageAccount say exactly
// where it is, so it can still be found (or cleaned up) later.
const storageAssetSchema = new mongoose.Schema({
    vendorId: {
        type: mongoose.Types.ObjectId,
        ref: 'Vendor',
        required: true,
        index: true
    },

    // image / video / file - see STORAGE_AREAS.
    area: {
        type: String,
        enum: VALID_STORAGE_AREAS,
        required: true
    },

    // The module the file belongs to, e.g. 'embroidery'.
    module: {
        type: String,
        required: true,
        trim: true,
        maxlength: 50
    },

    // Which provider holds the file.
    provider: {
        type: String,
        enum: VALID_STORAGE_PROVIDERS,
        required: true
    },

    // Public URL of the file.
    url: {
        type: String,
        required: true,
        maxlength: 2048
    },

    // What the provider needs to find the file again: Cloudinary public_id,
    // S3 / R2 object key, ImageKit fileId, or the local relative path.
    key: {
        type: String,
        required: true,
        maxlength: 1024
    },

    // Which account of that provider holds the file - never a secret, e.g.
    // "cloudinary:<cloudName>", "aws:<region>:<bucket>", "imagekit:<endpoint>",
    // "local". See storageCredentialsService.buildStorageAccountId.
    storageAccount: {
        type: String,
        trim: true,
        default: null,
        maxlength: 300
    },

    // Whose account it was uploaded to: 'vendor' (their own) or 'platform' (.env).
    credentialSource: {
        type: String,
        enum: ['vendor', 'platform'],
        required: true
    },

    // The name the file had on the user's device - for display only, never
    // part of any storage path.
    originalName: {
        type: String,
        trim: true,
        maxlength: ORIGINAL_NAME_MAX_LENGTH
    },

    // Format, as checked from the file's real content.
    extension: {
        type: String,
        required: true,
        maxlength: 10
    },
    mimeType: {
        type: String,
        required: true,
        maxlength: 150
    },

    // Bytes actually stored (after the lossless optimisation, for images).
    size: {
        type: Number,
        required: true,
        min: 0
    },

    // Images only.
    width: {
        type: Number,
        default: null
    },
    height: {
        type: Number,
        default: null
    },

    ...auditFields
}, {
    timestamps: true
});

// Every read is "this vendor's (area, module) assets that are not deleted".
storageAssetSchema.index({ vendorId: 1, area: 1, module: 1, status: 1 });

export default mongoose.model('StorageAsset', storageAssetSchema);
