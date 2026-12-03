import mongoose from 'mongoose';

// The images of a record in a master module (Embroidery, Makkhi, ...),
// in the vendor's order - the first one is the record's main image
// (thumbnail). Each entry points at a StorageAsset; url / width / height are
// copied onto the record so a list needs no second query.
//
// Spread into a schema definition:
//   new mongoose.Schema({ ...ownFields, ...recordImagesField, ...auditFields })

// Hard cap whatever a vendor's CompanyMaster limit says - one record can
// never carry more than this many images.
export const RECORD_IMAGES_HARD_MAX = 20;

const recordImageSchema = new mongoose.Schema({
    assetId: {
        type: mongoose.Types.ObjectId,
        ref: 'StorageAsset',
        required: true
    },
    url: {
        type: String,
        required: true,
        maxlength: 2048
    },
    width: {
        type: Number,
        default: null
    },
    height: {
        type: Number,
        default: null
    }
}, { _id: false });

export const recordImagesField = {
    images: {
        type: [recordImageSchema],
        default: [],
        validate: {
            validator: (images) => images.length <= RECORD_IMAGES_HARD_MAX,
            message: `A record can have at most ${RECORD_IMAGES_HARD_MAX} images.`
        }
    }
};
