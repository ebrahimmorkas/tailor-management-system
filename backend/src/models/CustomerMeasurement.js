import mongoose from 'mongoose';
import { auditFields } from './common/auditFields.js';

/*
| A customer's saved measurements for one cloth (Types of Clothes): what the
| next order is filled with.
|
|   subTypeIds   the sub types these values are for - several sub types can
|                share one profile (Kurta A and B the same, C its own); empty
|                = the cloth's own block (no sub types)
|   name         "Self", "Son"... - only shown when the vendor may keep
|                several profiles for one sub type (CompanyMaster
|                isMultipleMeasurementProfilesOn); otherwise one profile per
|                sub type, named DEFAULT_PROFILE_NAME
|   measurements the values (name / code copied from Measurement Master)
|   description  notes kept with the measurements
|   history      every change, newest last, capped at PROFILE_HISTORY_MAX
|
| Soft deleted (status 'D') like every record.
*/

export const PROFILE_NAME_MAX_LENGTH = 50;
export const PROFILE_DESCRIPTION_MAX_LENGTH = 1000;
export const PROFILE_VALUE_MAX_LENGTH = 50;
export const PROFILE_NOTE_MAX_LENGTH = 300;
export const DEFAULT_PROFILE_NAME = 'Default';
// Hard caps that stop an oversized document - far above real use.
export const PROFILE_MEASUREMENTS_MAX = 500;
export const PROFILE_SUB_TYPES_MAX = 200;
export const PROFILE_HISTORY_MAX = 50;
// Profiles one customer may have for one cloth (several people / sizes).
export const PROFILES_PER_CLOTH_MAX = 20;

export const PROFILE_SOURCES = Object.freeze({ ORDER: 'ORDER', MANUAL: 'MANUAL', MIGRATION: 'MIGRATION' });
export const PROFILE_SOURCE_VALUES = Object.values(PROFILE_SOURCES);
export const PROFILE_ACTIONS = Object.freeze(['CREATED', 'UPDATED', 'SUB_TYPES_CHANGED', 'RENAMED', 'DELETED']);

const measurementValueSchema = new mongoose.Schema({
    measurementId: { type: mongoose.Types.ObjectId, ref: 'MeasurementMaster', required: true },
    name: { type: String, required: true },
    code: { type: String, default: null },
    value: { type: String, required: true, maxlength: PROFILE_VALUE_MAX_LENGTH }
}, { _id: false });

const changeSchema = new mongoose.Schema({
    // A measurement's name, or 'Description' / 'Sub types' / 'Name'.
    field: { type: String, required: true },
    from: { type: String, default: null },
    to: { type: String, default: null }
}, { _id: false });

const historySchema = new mongoose.Schema({
    action: { type: String, enum: PROFILE_ACTIONS, required: true },
    source: { type: String, enum: PROFILE_SOURCE_VALUES, required: true },
    at: { type: Date, required: true },
    by: { type: mongoose.Types.ObjectId, default: null },
    byName: { type: String, default: null },
    orderNumber: { type: String, default: null },
    note: { type: String, maxlength: PROFILE_NOTE_MAX_LENGTH, default: null },
    changes: { type: [changeSchema], default: [] }
}, { _id: false });

const customerMeasurementSchema = new mongoose.Schema({
    vendorId: {
        type: mongoose.Types.ObjectId,
        ref: 'Vendor',
        required: true,
        index: true
    },
    customerId: { type: mongoose.Types.ObjectId, ref: 'Customer', required: true },
    clothTypeId: { type: mongoose.Types.ObjectId, ref: 'ClothType', required: true },
    clothTypeName: { type: String, required: true },
    subTypeIds: {
        type: [mongoose.Types.ObjectId],
        default: [],
        validate: { validator: (list) => list.length <= PROFILE_SUB_TYPES_MAX, message: `At most ${PROFILE_SUB_TYPES_MAX} sub types.` }
    },
    name: { type: String, trim: true, required: true, maxlength: PROFILE_NAME_MAX_LENGTH, default: DEFAULT_PROFILE_NAME },
    measurements: {
        type: [measurementValueSchema],
        default: [],
        validate: { validator: (list) => list.length <= PROFILE_MEASUREMENTS_MAX, message: `At most ${PROFILE_MEASUREMENTS_MAX} measurements.` }
    },
    description: { type: String, maxlength: PROFILE_DESCRIPTION_MAX_LENGTH, default: null },
    // The order that last filled / changed it.
    lastOrderId: { type: mongoose.Types.ObjectId, default: null },
    lastOrderNumber: { type: String, default: null },
    history: { type: [historySchema], default: [] },

    ...auditFields
}, {
    timestamps: true
});

// A customer's profiles, per cloth (prefetch on the order screen, the module page).
customerMeasurementSchema.index({ vendorId: 1, customerId: 1, status: 1, clothTypeId: 1 });
// Which profile holds a sub type (one per sub type when only one is allowed).
customerMeasurementSchema.index({ vendorId: 1, customerId: 1, clothTypeId: 1, subTypeIds: 1 });

export default mongoose.model('CustomerMeasurement', customerMeasurementSchema);
