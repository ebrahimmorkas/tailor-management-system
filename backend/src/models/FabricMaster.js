import mongoose from 'mongoose';
import { auditFields } from './common/auditFields.js';
import { recordImagesField } from './common/recordImages.js';
import { priceField } from './common/price.js';
import { rollSizeField, ROLL_SIZES_HARD_MAX } from './common/rollSize.js';

export const FABRIC_NAME_MIN_LENGTH = 1;
export const FABRIC_NAME_MAX_LENGTH = 100;
export const FABRIC_CODE_MIN_LENGTH = 1;
export const FABRIC_CODE_MAX_LENGTH = 20;
// Letters, numbers, - and _ (stored upper-cased).
export const FABRIC_CODE_PATTERN = /^[A-Z0-9_-]+$/;
export const FABRIC_DESCRIPTION_MAX_LENGTH = 250;
// Rolls of one size in the opening stock (entered with a new fabric). Every
// roll becomes its own FabricRoll document, so this keeps one request sane.
export const FABRIC_OPENING_ROLLS_MAX = 500;
// One row per roll size, so never more rows than sizes a vendor can list.
export const FABRIC_STOCK_ROWS_MAX = ROLL_SIZES_HARD_MAX;
// CompanyMaster.numberOfFabricsAllowed default - also used for a
// CompanyMaster written before that field existed (field missing).
export const DEFAULT_FABRICS_ALLOWED = 10;
// CompanyMaster.sizeOfImagesAllowedInFabricMaster default, in MB.
export const DEFAULT_FABRIC_IMAGE_SIZE_MB = 2;
// CompanyMaster.numberOfImagesAllowedInFabricMaster default - images per record.
export const DEFAULT_FABRIC_IMAGES_ALLOWED = 5;

// The stock of one roll size, worked out from this fabric's FabricRoll
// documents after every stock change (services/fabricStockService.js) so a
// list never has to add the rolls up.
const stockSummarySchema = new mongoose.Schema({
    rollSize: rollSizeField(),
    // Rolls with meters left (full + open).
    rolls: { type: Number, required: true, min: 0 },
    // Rolls never cut (remaining = roll size).
    fullRolls: { type: Number, required: true, min: 0 },
    // Meters left in all of them.
    meters: { type: Number, required: true, min: 0 }
}, { _id: false });

// The fabrics (cloth) a vendor keeps: name, code, optional description,
// price per meter, images and stock by roll size.
// Images: an ordered list, the first is the main one (models/common/recordImages.js),
// at most CompanyMaster.numberOfImagesAllowedInFabricMaster per record.
// Gated by the FABRIC_MASTER module + isFabricMasterFeatureOn (see
// routes/fabricMasterRoutes.js). Limited per vendor by
// CompanyMaster.numberOfFabricsAllowed (active + inactive count).
const fabricMasterSchema = new mongoose.Schema({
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
        minlength: FABRIC_NAME_MIN_LENGTH,
        maxlength: FABRIC_NAME_MAX_LENGTH
    },
    // Lower-cased name: the case-insensitive uniqueness key and the A-Z sort
    // key. Removed on soft delete so the name can be used again.
    nameKey: {
        type: String,
        maxlength: FABRIC_NAME_MAX_LENGTH
    },
    // Vendor-typed code, upper-cased (e.g. "FAB-01").
    code: {
        type: String,
        required: true,
        trim: true,
        uppercase: true,
        minlength: FABRIC_CODE_MIN_LENGTH,
        maxlength: FABRIC_CODE_MAX_LENGTH,
        match: [FABRIC_CODE_PATTERN, 'Code can contain only letters, numbers, - and _.']
    },
    // The code's uniqueness key (same value as code). Removed on soft delete
    // so the code can be used again; the deleted record keeps its code.
    codeKey: {
        type: String,
        maxlength: FABRIC_CODE_MAX_LENGTH
    },
    description: {
        type: String,
        trim: true,
        maxlength: FABRIC_DESCRIPTION_MAX_LENGTH,
        default: null
    },
    // Vendor-chosen display order among this vendor's live fabrics, 1..n
    // with no gaps (services/common/precedenceService.js).
    precedence: {
        type: Number,
        required: true,
        min: 1
    },
    // Price of ONE meter of this fabric (0 allowed).
    pricePerMeter: priceField({ required: true }),

    // Stock by roll size (only sizes with rolls in stock), smallest size
    // first. Every roll is its own FabricRoll document; this is their
    // summary. Never sent by the browser - stock changes go through Fabric
    // Stock (opening stock through the create form).
    stock: {
        type: [stockSummarySchema],
        default: []
    },
    // Totals of the summary above, so the list can show and sort by them.
    totalRolls: {
        type: Number,
        default: 0,
        min: 0
    },
    totalMeters: {
        type: Number,
        default: 0,
        min: 0
    },
    // The last roll number given out for this fabric (rolls are #1, #2, ...
    // per fabric, never reused).
    lastRollNumber: {
        type: Number,
        default: 0,
        min: 0
    },

    ...recordImagesField,

    ...auditFields
}, {
    timestamps: true
});

// Unique name and code per vendor - for live records only.
fabricMasterSchema.index(
    { vendorId: 1, nameKey: 1 },
    { unique: true, partialFilterExpression: { nameKey: { $type: 'string' } } }
);
fabricMasterSchema.index(
    { vendorId: 1, codeKey: 1 },
    { unique: true, partialFilterExpression: { codeKey: { $type: 'string' } } }
);
// Listing in the vendor's order, and the precedence shifts.
fabricMasterSchema.index({ vendorId: 1, status: 1, precedence: 1 });
// Listing: newest/oldest first, recently updated.
fabricMasterSchema.index({ vendorId: 1, status: 1, createdAt: -1 });
fabricMasterSchema.index({ vendorId: 1, status: 1, updatedAt: -1 });
// Stock: sort by stock, low-stock filter.
fabricMasterSchema.index({ vendorId: 1, status: 1, totalMeters: 1 });

export default mongoose.model('FabricMaster', fabricMasterSchema);
