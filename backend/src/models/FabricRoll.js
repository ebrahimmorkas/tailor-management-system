import mongoose from 'mongoose';
import { auditFields } from './common/auditFields.js';
import { rollSizeField } from './common/rollSize.js';

// Meters are kept with at most 2 decimals (e.g. 26.5 m left of a 30 m roll).
export const ROLL_METERS_DECIMALS = 2;

// One physical roll of a fabric and the meters left in it. Created by the
// Opening / Increase stock entries; cut by Decrease; corrected by
// Adjustment (services/fabricStockService.js). A roll with 0 m left stays
// (status 'A') so its history keeps pointing at it - "in stock" means
// remainingMeters > 0. Never deleted on its own; the fabric's summary
// (FabricMaster.stock) is worked out from these.
const fabricRollSchema = new mongoose.Schema({
    vendorId: {
        type: mongoose.Types.ObjectId,
        ref: 'Vendor',
        required: true,
        index: true
    },
    fabricId: {
        type: mongoose.Types.ObjectId,
        ref: 'FabricMaster',
        required: true
    },
    // #1, #2, ... per fabric (FabricMaster.lastRollNumber), never reused.
    rollNumber: {
        type: Number,
        required: true,
        min: 1,
        validate: { validator: Number.isInteger, message: 'Roll number must be a whole number.' }
    },
    // Meters in the roll when it came in. Stays even if the vendor later
    // removes this size from CompanySettings.fabricRollSizes.
    rollSize: rollSizeField(),
    // 0 .. rollSize.
    remainingMeters: {
        type: Number,
        required: true,
        min: 0,
        validate: {
            validator(value) {
                return Math.round(value * 100) / 100 === value && (typeof this.rollSize !== 'number' || value <= this.rollSize);
            },
            message: 'Remaining meters must be between 0 and the roll size, with at most 2 decimals.'
        }
    },
    // The entry that brought the roll in (Opening / Increase).
    receivedEntryId: {
        type: mongoose.Types.ObjectId,
        ref: 'FabricStockEntry',
        default: null
    },

    ...auditFields
}, {
    timestamps: true
});

// One number per roll of a fabric.
fabricRollSchema.index({ fabricId: 1, rollNumber: 1 }, { unique: true });
// A fabric's rolls by size / number; the summary aggregate.
fabricRollSchema.index({ vendorId: 1, fabricId: 1, status: 1, rollSize: 1, rollNumber: 1 });

export default mongoose.model('FabricRoll', fabricRollSchema);
