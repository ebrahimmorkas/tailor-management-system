import mongoose from 'mongoose';
import { auditFields } from './common/auditFields.js';
import { priceField } from './common/price.js';

export const CLOTH_TYPE_NAME_MIN_LENGTH = 1;
export const CLOTH_TYPE_NAME_MAX_LENGTH = 100;
// CompanyMaster.numberOfTypesOfClothesAllowed default - also used for a
// CompanyMaster written before that field existed (field missing).
export const DEFAULT_TYPES_OF_CLOTHES_ALLOWED = 10;

// The main types of clothes a vendor stitches (Kurta, Izar, ...). Each can
// have sub types (models/ClothSubType.js).
// Gated by the TYPES_OF_CLOTHES module + isTypesOfClothesFeatureOn (see
// routes/typesOfClothesRoutes.js). Limited per vendor by
// CompanyMaster.numberOfTypesOfClothesAllowed (active + inactive count).
const clothTypeSchema = new mongoose.Schema({
    vendorId: {
        type: mongoose.Types.ObjectId,
        ref: 'Vendor',
        required: true,
        index: true
    },
    // As the vendor typed it (sanitized by the Joi schema).
    name: {
        type: String,
        required: true,
        trim: true,
        minlength: CLOTH_TYPE_NAME_MIN_LENGTH,
        maxlength: CLOTH_TYPE_NAME_MAX_LENGTH
    },
    // Lower-cased name: the case-insensitive uniqueness key and the A-Z sort
    // key. Removed on soft delete so the name can be used again.
    nameKey: {
        type: String,
        maxlength: CLOTH_TYPE_NAME_MAX_LENGTH
    },
    // Vendor-chosen display order among this vendor's live types, 1..n with
    // no gaps (services/common/precedenceService.js).
    precedence: {
        type: Number,
        required: true,
        min: 1
    },
    // Price for one piece, used on orders when the type is ordered without a
    // sub type (it has none, or sub types are off for the vendor). Optional:
    // a type whose sub types carry the prices needs none. null = not set.
    price: priceField(),

    ...auditFields
}, {
    timestamps: true
});

// "Kurta" / "KURTA" are the same type - for live records only.
clothTypeSchema.index(
    { vendorId: 1, nameKey: 1 },
    { unique: true, partialFilterExpression: { nameKey: { $type: 'string' } } }
);
// Listing in the vendor's order, and the precedence shifts.
clothTypeSchema.index({ vendorId: 1, status: 1, precedence: 1 });
// Listing: newest/oldest first, recently updated.
clothTypeSchema.index({ vendorId: 1, status: 1, createdAt: -1 });
clothTypeSchema.index({ vendorId: 1, status: 1, updatedAt: -1 });

export default mongoose.model('ClothType', clothTypeSchema);
