import mongoose from 'mongoose';
import { auditFields } from './common/auditFields.js';
import { priceField } from './common/price.js';

export const CLOTH_SUB_TYPE_NAME_MIN_LENGTH = 1;
export const CLOTH_SUB_TYPE_NAME_MAX_LENGTH = 100;
// CompanyMaster.numberOfSubTypesOfClothesAllowed default - a limit PER TYPE
// (5 = up to 5 under Kurta and another 5 under Izar).
export const DEFAULT_SUB_TYPES_OF_CLOTHES_ALLOWED = 10;

// The sub types of one cloth type (Kurta -> Kurta1, Kurta2, ...).
// Gated by the TYPES_OF_CLOTHES module + isTypesOfClothesFeatureOn +
// isSubTypesOfClothesFeatureOn (see routes/typesOfClothesRoutes.js).
// Rules kept by services/clothSubTypeService.js:
//   - an active sub type always has an active parent type (deactivating the
//     type deactivates its sub types; deleting it deletes them);
//   - names are unique within the parent type, not across types.
const clothSubTypeSchema = new mongoose.Schema({
    vendorId: {
        type: mongoose.Types.ObjectId,
        ref: 'Vendor',
        required: true,
        index: true
    },
    clothTypeId: {
        type: mongoose.Types.ObjectId,
        ref: 'ClothType',
        required: true
    },
    name: {
        type: String,
        required: true,
        trim: true,
        minlength: CLOTH_SUB_TYPE_NAME_MIN_LENGTH,
        maxlength: CLOTH_SUB_TYPE_NAME_MAX_LENGTH
    },
    // Lower-cased name, unique within the parent type; removed on soft delete.
    nameKey: {
        type: String,
        maxlength: CLOTH_SUB_TYPE_NAME_MAX_LENGTH
    },
    // Display order within the parent type, 1..n with no gaps.
    precedence: {
        type: Number,
        required: true,
        min: 1
    },
    // Price for one piece - the default amount per piece on orders.
    price: priceField({ required: true }),

    ...auditFields
}, {
    timestamps: true
});

// "Kurta1" twice under Kurta is refused; under Kurta and Izar is fine.
clothSubTypeSchema.index(
    { vendorId: 1, clothTypeId: 1, nameKey: 1 },
    { unique: true, partialFilterExpression: { nameKey: { $type: 'string' } } }
);
// Listing in the vendor's order, precedence shifts, counts and cascades per type.
clothSubTypeSchema.index({ vendorId: 1, clothTypeId: 1, status: 1, precedence: 1 });
clothSubTypeSchema.index({ vendorId: 1, clothTypeId: 1, status: 1, createdAt: -1 });
clothSubTypeSchema.index({ vendorId: 1, clothTypeId: 1, status: 1, updatedAt: -1 });

export default mongoose.model('ClothSubType', clothSubTypeSchema);
