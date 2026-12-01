import mongoose from 'mongoose';

// The status + audit fields every collection carries (same set as the
// e-commerce project). Spread into a schema definition:
//   new mongoose.Schema({ ...ownFields, ...auditFields }, { timestamps: true })
// status: 'A' = active, 'I' = inactive, 'D' = deleted (soft delete).
export const auditFields = {
    status: {
        type: String,
        enum: ['I', 'A', 'D'],
        default: 'A',
        required: true
    },
    createdBy: {
        type: mongoose.Types.ObjectId,
        index: true
    },
    updatedBy: {
        type: mongoose.Types.ObjectId,
        index: true
    },
    deletedBy: {
        type: mongoose.Types.ObjectId,
        index: true
    },
    deletedDate: {
        type: Date,
        default: null
    },
    inActiveMarkedBy: {
        type: mongoose.Types.ObjectId,
        default: null,
        index: true
    },
    activeMarkedBy: {
        type: mongoose.Types.ObjectId,
        index: true
    },
    activeMarkedDate: {
        type: Date,
        default: null
    },
    inactiveMarkedDate: {
        type: Date,
        default: null
    }
};
