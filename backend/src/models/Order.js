import mongoose from 'mongoose';
import { auditFields } from './common/auditFields.js';

/*
| An order as it was taken, with every price copied in (a snapshot): later
| price changes in the masters never change a saved order.
|
| Order
|   items[]            one per cloth (Types of Clothes), in screen order
|     blocks[]         one per sub type, or one (subTypeId null) for a cloth
|                      shown without sub types
|       amount         the sub type's amount: calculatedAmount, or typed over
|       sets[]         "Measurement 1, 2, ..." - pieces of one size
|         measurements[]  the values typed (name / code copied)
|         embroideries[] / makkhis[]  designs on some of the pieces
|         fabrics[]    what the pieces are cut from - their pieces add up to
|                      the set's quantity:
|                        shop     - a Fabric Master fabric, charged per
|                                   meter; rolls[] = what was cut from which
|                                   roll (empty when stock is not tracked)
|                        customer - the customer's own cloth: no charge,
|                                   meters only for reference
*/

export const ORDER_NUMBER_MAX_LENGTH = 20;
// CompanyMaster.numberOfOrdersAllowed / numberOfOrdersAllowedInMonth when the
// platform owner has not set them (null = unlimited is set explicitly).
export const ORDERS_LIMIT_WHEN_MISSING = 0;
export const FABRIC_SOURCES = Object.freeze(['shop', 'customer']);

const money = { type: Number, min: 0, required: true };
const nullableMoney = { type: Number, min: 0, default: null };
const meters = { type: Number, min: 0 };

const measurementValueSchema = new mongoose.Schema({
    measurementId: { type: mongoose.Types.ObjectId, ref: 'MeasurementMaster', required: true },
    name: { type: String, required: true },
    code: { type: String, default: null },
    value: { type: String, required: true }
}, { _id: false });

const designTagSchema = new mongoose.Schema({
    designId: { type: mongoose.Types.ObjectId, required: true },
    name: { type: String, required: true },
    code: { type: String, default: null },
    // Price for one piece at the time of the order (null = none set = 0).
    price: nullableMoney,
    pieces: { type: Number, min: 1, required: true },
    amount: money
}, { _id: false });

const cutSchema = new mongoose.Schema({
    rollId: { type: mongoose.Types.ObjectId, ref: 'FabricRoll', required: true },
    rollNumber: { type: Number, required: true },
    rollSize: { type: Number, required: true },
    meters: { ...meters, required: true }
}, { _id: false });

const fabricLineSchema = new mongoose.Schema({
    source: { type: String, enum: FABRIC_SOURCES, required: true },
    // shop only.
    fabricId: { type: mongoose.Types.ObjectId, ref: 'FabricMaster', default: null },
    fabricName: { type: String, default: null },
    fabricCode: { type: String, default: null },
    pricePerMeter: nullableMoney,
    pieces: { type: Number, min: 1, required: true },
    // For one piece; customer's fabric: optional, for reference.
    metersPerPiece: { ...meters, default: null },
    totalMeters: { ...meters, default: null },
    // pieces x metersPerPiece x pricePerMeter (0 for the customer's fabric).
    amount: money,
    rolls: { type: [cutSchema], default: [] }
}, { _id: false });

const measurementSetSchema = new mongoose.Schema({
    quantity: { type: Number, min: 1, required: true },
    description: { type: String, default: null },
    measurements: { type: [measurementValueSchema], default: [] },
    embroideries: { type: [designTagSchema], default: [] },
    makkhis: { type: [designTagSchema], default: [] },
    fabrics: { type: [fabricLineSchema], default: [] }
}, { _id: false });

const blockSchema = new mongoose.Schema({
    // null = the cloth's own block (no sub types).
    subTypeId: { type: mongoose.Types.ObjectId, ref: 'ClothSubType', default: null },
    subTypeName: { type: String, default: null },
    // Price for one piece (sub type's, or the cloth's own) at the time.
    unitPrice: nullableMoney,
    quantity: { type: Number, min: 1, required: true },
    stitchingAmount: money,
    designsAmount: money,
    fabricAmount: money,
    calculatedAmount: money,
    // What the order charges for this block - calculatedAmount unless typed over.
    amount: money,
    amountOverridden: { type: Boolean, default: false },
    sets: { type: [measurementSetSchema], default: [] }
}, { _id: false });

const itemSchema = new mongoose.Schema({
    clothTypeId: { type: mongoose.Types.ObjectId, ref: 'ClothType', required: true },
    clothTypeName: { type: String, required: true },
    includeEmbroidery: { type: Boolean, default: false },
    includeMakkhi: { type: Boolean, default: false },
    quantity: { type: Number, min: 1, required: true },
    subtotal: money,
    blocks: { type: [blockSchema], default: [] }
}, { _id: false });

const orderSchema = new mongoose.Schema({
    vendorId: {
        type: mongoose.Types.ObjectId,
        ref: 'Vendor',
        required: true,
        index: true
    },
    // Unique per vendor, deleted orders included (never reused).
    orderNumber: {
        type: String,
        required: true,
        trim: true,
        uppercase: true,
        maxlength: ORDER_NUMBER_MAX_LENGTH
    },
    orderDate: { type: Date, required: true },
    customerId: { type: mongoose.Types.ObjectId, ref: 'Customer', default: null },
    // The customer as they were at the time.
    customer: {
        name: { type: String, default: null },
        billNumber: { type: String, default: null },
        phoneNumber: { type: String, default: null }
    },
    items: { type: [itemSchema], default: [] },
    totalQuantity: { type: Number, min: 1, required: true },
    totalAmount: money,

    ...auditFields
}, {
    timestamps: true
});

orderSchema.index({ vendorId: 1, orderNumber: 1 }, { unique: true });
orderSchema.index({ vendorId: 1, status: 1, orderDate: -1 });
orderSchema.index({ vendorId: 1, customerId: 1, orderDate: -1 });
// Orders list sorted by amount.
orderSchema.index({ vendorId: 1, status: 1, totalAmount: -1 });

export default mongoose.model('Order', orderSchema);
