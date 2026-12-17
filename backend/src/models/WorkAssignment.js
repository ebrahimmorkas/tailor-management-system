import mongoose from 'mongoose';
import { auditFields } from './common/auditFields.js';
import { WORK_LOCATION_VALUES } from './WorkMaster.js';
import { ORDER_NUMBER_MAX_LENGTH } from './Order.js';

/*
| One piece of work given to one worker: some pieces of ONE measurement set
| of an order (a cloth › sub type › "Measurement N" = pieces of one size) for
| ONE Work Master work.
|
|   ASSIGNED     - planned, not handed over yet
|   IN_PROGRESS  - handed over (givenDate): in house = the worker is on it,
|                  out house = the pieces are outside with the worker
|   COMPLETED    - every piece done / returned (completedDate = last receipt)
|   CANCELLED    - nothing done and taken back
|
| receipts[] - pieces done (in house) / returned (out house), a few at a time;
| completedPieces is their sum. Closing an assignment that has some pieces
| done (cancel or reassign) lowers `pieces` to what was done and marks it
| COMPLETED - the rest are free to be given again.
|
| Names (order number, customer, cloth, sub type, work, worker) are copied in
| so lists and the dashboard never join other collections; the order's names
| / set numbers are refreshed when the order is edited.
|
| `status` (audit field) stays 'A' - assignments are never deleted, they are
| cancelled (workStatus) so their history is kept.
*/

export const WORK_STATUSES = Object.freeze({
    ASSIGNED: 'ASSIGNED',
    IN_PROGRESS: 'IN_PROGRESS',
    COMPLETED: 'COMPLETED',
    CANCELLED: 'CANCELLED'
});
export const WORK_STATUS_VALUES = Object.values(WORK_STATUSES);
// Still with a worker (counts towards their load / "where are my clothes").
export const OPEN_WORK_STATUSES = Object.freeze([WORK_STATUSES.ASSIGNED, WORK_STATUSES.IN_PROGRESS]);
// Hold pieces of the set for the work (everything but CANCELLED).
export const HOLDING_WORK_STATUSES = Object.freeze([WORK_STATUSES.ASSIGNED, WORK_STATUSES.IN_PROGRESS, WORK_STATUSES.COMPLETED]);

export const WORK_PRIORITIES = Object.freeze({ LOW: 'LOW', NORMAL: 'NORMAL', HIGH: 'HIGH', URGENT: 'URGENT' });
export const WORK_PRIORITY_VALUES = Object.values(WORK_PRIORITIES);
export const DEFAULT_WORK_PRIORITY = WORK_PRIORITIES.NORMAL;
// Sort key: higher = more important.
export const WORK_PRIORITY_RANK = Object.freeze({ LOW: 1, NORMAL: 2, HIGH: 3, URGENT: 4 });

export const ASSIGNMENT_INSTRUCTIONS_MAX_LENGTH = 1000;
export const ASSIGNMENT_NOTE_MAX_LENGTH = 300;
// Hard caps that stop an oversized document - far above real use.
export const ASSIGNMENT_RECEIPTS_MAX = 200;
export const ASSIGNMENT_HISTORY_MAX = 100;

export const ASSIGNMENT_ACTIONS = Object.freeze([
    'ASSIGNED', 'UPDATED', 'GIVEN', 'RECEIVED', 'RECEIPT_UNDONE', 'COMPLETED', 'CANCELLED', 'CLOSED', 'REASSIGNED_TO', 'REASSIGNED_FROM'
]);

const userName = { type: String, default: null };

const receiptSchema = new mongoose.Schema({
    pieces: { type: Number, min: 1, required: true },
    // The day they came back / were finished.
    date: { type: Date, required: true },
    note: { type: String, maxlength: ASSIGNMENT_NOTE_MAX_LENGTH, default: null },
    recordedBy: { type: mongoose.Types.ObjectId, default: null },
    recordedByName: userName,
    recordedAt: { type: Date, required: true }
}, { _id: false });

const historySchema = new mongoose.Schema({
    action: { type: String, enum: ASSIGNMENT_ACTIONS, required: true },
    at: { type: Date, required: true },
    by: { type: mongoose.Types.ObjectId, default: null },
    byName: userName,
    note: { type: String, maxlength: ASSIGNMENT_NOTE_MAX_LENGTH * 2, default: null }
}, { _id: false });

const workAssignmentSchema = new mongoose.Schema({
    vendorId: {
        type: mongoose.Types.ObjectId,
        ref: 'Vendor',
        required: true,
        index: true
    },

    // --- What: which pieces of which order --------------------------------
    orderId: { type: mongoose.Types.ObjectId, ref: 'Order', required: true },
    orderNumber: { type: String, required: true, maxlength: ORDER_NUMBER_MAX_LENGTH },
    customerName: { type: String, default: null },
    customerPhone: { type: String, default: null },
    clothTypeId: { type: mongoose.Types.ObjectId, ref: 'ClothType', required: true },
    clothTypeName: { type: String, required: true },
    // null = the cloth's own block (no sub types).
    subTypeId: { type: mongoose.Types.ObjectId, ref: 'ClothSubType', default: null },
    subTypeName: { type: String, default: null },
    // Order.items[].blocks[].sets[].key - stable across order edits.
    setKey: { type: String, required: true, maxlength: 32 },
    // "Measurement N" as the order shows it now (1-based).
    setNumber: { type: Number, min: 1, required: true },

    // --- The work and who does it ------------------------------------------
    workId: { type: mongoose.Types.ObjectId, ref: 'WorkMaster', required: true },
    workName: { type: String, required: true },
    workLocation: { type: String, enum: WORK_LOCATION_VALUES, required: true },
    workerId: { type: mongoose.Types.ObjectId, ref: 'User', required: true },
    workerName: { type: String, required: true },

    // --- How many, when, how important ---------------------------------------
    pieces: { type: Number, min: 1, required: true },
    completedPieces: { type: Number, min: 0, default: 0 },
    priority: { type: String, enum: WORK_PRIORITY_VALUES, default: DEFAULT_WORK_PRIORITY, required: true },
    priorityRank: { type: Number, min: 1, max: 4, default: WORK_PRIORITY_RANK.NORMAL },
    // Planned start and the day it must be done by (both optional).
    startDate: { type: Date, default: null },
    endDate: { type: Date, default: null },
    // Only on work given before instructions were taken off the screens.
    instructions: { type: String, maxlength: ASSIGNMENT_INSTRUCTIONS_MAX_LENGTH, default: null },

    // --- Progress --------------------------------------------------------------
    workStatus: { type: String, enum: WORK_STATUS_VALUES, default: WORK_STATUSES.ASSIGNED, required: true },
    // Handed over (in house) / given out (out house).
    givenDate: { type: Date, default: null },
    // Every piece done / returned.
    completedDate: { type: Date, default: null },
    receipts: {
        type: [receiptSchema],
        default: [],
        validate: { validator: (list) => list.length <= ASSIGNMENT_RECEIPTS_MAX, message: `At most ${ASSIGNMENT_RECEIPTS_MAX} receipts.` }
    },
    cancelReason: { type: String, maxlength: ASSIGNMENT_NOTE_MAX_LENGTH, default: null },
    cancelledAt: { type: Date, default: null },
    cancelledBy: { type: mongoose.Types.ObjectId, default: null },
    // Reassigning closes this one and opens a new one for the pieces left.
    reassignedFromId: { type: mongoose.Types.ObjectId, default: null },
    reassignedToId: { type: mongoose.Types.ObjectId, default: null },
    // Newest last; capped at ASSIGNMENT_HISTORY_MAX (oldest dropped).
    history: { type: [historySchema], default: [] },

    ...auditFields
}, {
    timestamps: true
});

// One order's assignments (the order's work screen, the piece counts, the
// order's progress).
workAssignmentSchema.index({ vendorId: 1, orderId: 1, workStatus: 1 });
// Assignments list (newest first) + filters, and the dashboard's counts.
workAssignmentSchema.index({ vendorId: 1, workStatus: 1, createdAt: -1 });
// Overdue (open, end date passed).
workAssignmentSchema.index({ vendorId: 1, workStatus: 1, endDate: 1 });
// A worker's load and "My Work".
workAssignmentSchema.index({ vendorId: 1, workerId: 1, workStatus: 1, createdAt: -1 });
// Per-work counts, and "is this work still in use" (Work Master delete).
workAssignmentSchema.index({ vendorId: 1, workId: 1, workStatus: 1 });

export default mongoose.model('WorkAssignment', workAssignmentSchema);
