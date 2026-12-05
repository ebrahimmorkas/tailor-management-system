import MeasurementMaster, {
    DEFAULT_MEASUREMENT_IMAGE_SIZE_MB,
    DEFAULT_MEASUREMENT_IMAGES_ALLOWED,
    MEASUREMENT_CODE_MAX_LENGTH
} from '../src/models/MeasurementMaster.js';
import CompanyMaster from '../src/models/CompanyMaster.js';
import redisKeys from '../src/utils/redisKeys.js';
import { runSeed } from '../seeds/seedUtils.js';

// One-time migration for Measurement Master's code / description / images:
//   1. every CompanyMaster without the new image limits gets the defaults
//      (imageSizeAllowedInMeasurement, numberOfImagesAllowedInMeasurement) -
//      without them the create / update form would be refused;
//   2. every measurement without a code gets one: M-001, M-002, ... in the
//      vendor's order, skipping codes already taken. A live record also gets
//      its codeKey (the uniqueness key); a deleted one keeps none.
//   3. description / images are set to empty where missing.
//
//   npm run migrate:measurement-codes      (also part of npm run seed:dev)
//
// Safe to re-run: only records still missing a value are touched.
const CODE_PREFIX = 'M-';

const nextFreeCode = (taken, start) => {
    try {
        let n = start;
        let code;
        do {
            code = `${CODE_PREFIX}${String(n).padStart(3, '0')}`;
            n += 1;
        } while (taken.has(code));
        if (code.length > MEASUREMENT_CODE_MAX_LENGTH) throw new Error(`Generated code ${code} is too long`);
        return { code, next: n };
    } catch (err) {
        throw err;
    }
};

const fillCompanyMasters = async () => {
    try {
        const [size, count] = await Promise.all([
            CompanyMaster.collection.updateMany(
                { imageSizeAllowedInMeasurement: { $exists: false } },
                { $set: { imageSizeAllowedInMeasurement: DEFAULT_MEASUREMENT_IMAGE_SIZE_MB } }
            ),
            CompanyMaster.collection.updateMany(
                { numberOfImagesAllowedInMeasurement: { $exists: false } },
                { $set: { numberOfImagesAllowedInMeasurement: DEFAULT_MEASUREMENT_IMAGES_ALLOWED } }
            )
        ]);
        return `CompanyMaster: image size set on ${size.modifiedCount}, image count set on ${count.modifiedCount}`;
    } catch (err) {
        throw err;
    }
};

const fillCodes = async () => {
    try {
        const collection = MeasurementMaster.collection;
        const vendorIds = await collection.distinct('vendorId', { code: { $exists: false } });
        let updated = 0;
        for (const vendorId of vendorIds) {
            const taken = new Set(await collection.distinct('code', { vendorId, code: { $type: 'string' } }));
            const missing = await collection
                .find({ vendorId, code: { $exists: false } }, { projection: { _id: 1, status: 1 } })
                .sort({ status: 1, precedence: 1, createdAt: 1, _id: 1 })
                .toArray();
            let counter = 1;
            const ops = missing.map((record) => {
                const { code, next } = nextFreeCode(taken, counter);
                counter = next;
                taken.add(code);
                const set = { code };
                if (record.status !== 'D') set.codeKey = code;
                return { updateOne: { filter: { _id: record._id, code: { $exists: false } }, update: { $set: set } } };
            });
            if (ops.length) {
                const result = await collection.bulkWrite(ops, { ordered: true });
                updated += result.modifiedCount;
            }
        }
        const [description, images] = await Promise.all([
            collection.updateMany({ description: { $exists: false } }, { $set: { description: null } }),
            collection.updateMany({ images: { $exists: false } }, { $set: { images: [] } })
        ]);
        return `MeasurementMaster: ${updated} code(s) given, description set on ${description.modifiedCount}, images set on ${images.modifiedCount}`;
    } catch (err) {
        throw err;
    }
};

runSeed('measurementCodesAndImages', async () => {
    try {
        // The new code index must exist before codes are written, so a clash
        // fails here instead of leaving two live records with one code.
        await MeasurementMaster.syncIndexes();
        const lines = [await fillCompanyMasters(), await fillCodes()];
        const vendorIds = await CompanyMaster.distinct('vendorId');
        return {
            message: lines.join('; '),
            redisKeysToClear: vendorIds.map((vendorId) => redisKeys.companyMaster(String(vendorId)))
        };
    } catch (err) {
        throw err;
    }
});
