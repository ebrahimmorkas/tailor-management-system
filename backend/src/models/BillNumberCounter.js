import mongoose from 'mongoose';
import { auditFields } from './common/auditFields.js';

// The auto-generated bill number counter - one document per vendor.
// `sequence` is the last number handed out (0 = none yet). Kept out of
// CompanySettings on purpose: it changes on every new customer, and
// CompanySettings is Redis-cached, so bumping it there would invalidate the
// cache on every create. See billNumberService.generateBillNumber.
const billNumberCounterSchema = new mongoose.Schema({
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

export default mongoose.model('BillNumberCounter', billNumberCounterSchema);
