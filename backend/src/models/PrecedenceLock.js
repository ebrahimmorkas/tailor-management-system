import mongoose from 'mongoose';
import { auditFields } from './common/auditFields.js';

// A short-lived lock on ONE ordered list (e.g. "this vendor's cloth types",
// "the sub types of Kurta"), held while services/common/precedenceService.js
// renumbers that list. MongoDB runs standalone here (no transactions), so
// this is what keeps two simultaneous inserts / moves / deletes from leaving
// duplicate or missing precedence numbers.
//
// The holder deletes its lock when done. A lock whose holder crashed simply
// expires (expiresAt) and is taken over; the TTL index removes stale ones.
const precedenceLockSchema = new mongoose.Schema({
    vendorId: {
        type: mongoose.Types.ObjectId,
        ref: 'Vendor',
        required: true
    },
    // Model + list, e.g. "ClothSubType:clothTypeId=...|vendorId=...".
    key: {
        type: String,
        required: true,
        unique: true,
        maxlength: 300
    },
    // Random per holder - only the holder can release it.
    token: {
        type: String,
        required: true
    },
    expiresAt: {
        type: Date,
        required: true
    },

    ...auditFields
}, {
    timestamps: true
});

// Clean-up of locks left behind by a crashed process (an hour after expiry).
precedenceLockSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 3600 });

export default mongoose.model('PrecedenceLock', precedenceLockSchema);
