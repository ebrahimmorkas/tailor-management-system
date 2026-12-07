import mongoose from 'mongoose';
import { auditFields } from './common/auditFields.js';

// The auto-generated order number counter - one document per vendor.
// `sequence` is the last number handed out (0 = none yet). Kept out of
// CompanySettings (Redis-cached) for the same reason as BillNumberCounter.
// See services/common/sequenceNumberService.js.
const orderNumberCounterSchema = new mongoose.Schema({
    vendorId: {
        type: mongoose.Types.ObjectId,
        ref: 'Vendor',
        required: true,
        unique: true,
        index: true
    },
    sequence: {
        type: Number,
        default: 0,
        min: 0
    },

    ...auditFields
}, {
    timestamps: true
});

export default mongoose.model('OrderNumberCounter', orderNumberCounterSchema);
