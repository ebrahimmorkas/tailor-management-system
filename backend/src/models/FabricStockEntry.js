import mongoose from 'mongoose';
import { auditFields } from './common/auditFields.js';

export const STOCK_ENTRY_TYPES = Object.freeze(['opening', 'increase', 'decrease', 'adjustment']);
// Reasons a user may pick, per type (opening / adjustment have none to pick).
export const STOCK_REASONS = Object.freeze({
    increase: Object.freeze(['purchase', 'returned']),
    decrease: Object.freeze(['usedForOrder', 'damaged', 'returnedToSupplier', 'other'])
});
// Reasons only the system writes (never picked by a user): meters put back
// on the rolls an order was cut from, when the order is edited to use less
// or deleted with "return to stock".
export const STOCK_SYSTEM_REASONS = Object.freeze({
    increase: Object.freeze(['returnedFromOrder'])
});
export const STOCK_REASON_LABELS = Object.freeze({
    purchase: 'Purchase / received',
    returned: 'Returned',
    returnedFromOrder: 'Returned from order',
    usedForOrder: 'Used for order',
    damaged: 'Damaged',
    returnedToSupplier: 'Returned to supplier',
    other: 'Other'
});
export const STOCK_NOTE_MAX_LENGTH = 500;
// Rolls one Increase may bring in, and rolls one Decrease / Adjustment may
// touch - every one is a line below, so this keeps an entry (and a request)
// a sane size.
export const STOCK_ENTRY_ROLLS_MAX = 500;
// Opening stock of a new fabric, all sizes together.
export const STOCK_OPENING_ROLLS_TOTAL_MAX = 1000;

// What happened to one roll in an entry.
const stockLineSchema = new mongoose.Schema({
    rollId: { type: mongoose.Types.ObjectId, ref: 'FabricRoll', required: true },
    rollNumber: { type: Number, required: true },
    rollSize: { type: Number, required: true },
    metersBefore: { type: Number, required: true, min: 0 },
    metersAfter: { type: Number, required: true, min: 0 }
}, { _id: false });

// A fabric's stock (meters and rolls in stock) at a moment.
const stockTotalsSchema = new mongoose.Schema({
    meters: { type: Number, required: true, min: 0 },
    rolls: { type: Number, required: true, min: 0 }
}, { _id: false });

// One change to a fabric's stock - the audit trail. Written once and never
// edited or deleted: a mistake is fixed with a new entry.
//   opening    - the stock entered with a new fabric (full rolls)
//   increase   - rolls brought in (full rolls), reason purchase / returned
//   decrease   - meters cut from / whole rolls taken out of rolls
//   adjustment - rolls' remaining meters set to a counted value
const fabricStockEntrySchema = new mongoose.Schema({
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
    // The fabric as it was named at the time (the history stays readable
    // after a rename or delete).
    fabricName: { type: String, required: true, maxlength: 100 },
    fabricCode: { type: String, required: true, maxlength: 20 },
    type: {
        type: String,
        enum: STOCK_ENTRY_TYPES,
        required: true
    },
    reason: {
        type: String,
        enum: [...STOCK_REASONS.increase, ...STOCK_SYSTEM_REASONS.increase, ...STOCK_REASONS.decrease, null],
        default: null
    },
    note: {
        type: String,
        trim: true,
        maxlength: STOCK_NOTE_MAX_LENGTH,
        default: null
    },
    // When it happened, as the user said (today or earlier). createdAt is
    // when it was recorded.
    entryDate: {
        type: Date,
        required: true
    },
    lines: {
        type: [stockLineSchema],
        validate: {
            validator: (lines) => lines.length >= 1 && lines.length <= STOCK_OPENING_ROLLS_TOTAL_MAX,
            message: 'An entry must change between 1 and 1000 rolls.'
        }
    },
    // Cut for / returned from an order (reason usedForOrder /
    // returnedFromOrder): which one, as numbered then. An order's entries
    // added up give what it still has cut from each roll.
    orderId: { type: mongoose.Types.ObjectId, ref: 'Order', default: null },
    orderNumber: { type: String, default: null },
    // Sum of (metersAfter - metersBefore): + in, - out.
    metersChange: { type: Number, required: true },
    // The fabric's stock just before and just after.
    before: { type: stockTotalsSchema, required: true },
    after: { type: stockTotalsSchema, required: true },

    ...auditFields
}, {
    timestamps: true
});

// A fabric's history, newest first; the all-fabrics history and its filters.
fabricStockEntrySchema.index({ vendorId: 1, fabricId: 1, entryDate: -1, createdAt: -1 });
fabricStockEntrySchema.index({ vendorId: 1, entryDate: -1, createdAt: -1 });
fabricStockEntrySchema.index({ vendorId: 1, createdBy: 1, entryDate: -1 });
// An order's stock entries.
fabricStockEntrySchema.index({ vendorId: 1, orderId: 1 }, { partialFilterExpression: { orderId: { $type: 'objectId' } } });

export default mongoose.model('FabricStockEntry', fabricStockEntrySchema);
