import ClothType from '../src/models/ClothType.js';
import ClothSubType from '../src/models/ClothSubType.js';
import EmbroideryMaster from '../src/models/EmbroideryMaster.js';
import MakkhiMaster from '../src/models/MakkhiMaster.js';
import { LIVE_STATUSES } from '../src/services/common/precedenceService.js';
import { runSeed } from '../seeds/seedUtils.js';

// One-time migration: gives every live (active + inactive) record saved
// before `price` existed a random starting price, rounded to 10, so orders
// can be priced at once. The vendor corrects them in each master.
//
//   npm run migrate:prices      (also run by npm run seed:dev)
//
// Only records without a price (missing or null) are touched, so it is safe
// to re-run and never overwrites a price someone typed. Deleted records are
// left alone. Records are streamed with a cursor and written in batches, so
// memory stays flat however many there are.
const TARGETS = Object.freeze([
    { Model: ClothType, label: 'types of clothes', min: 300, max: 1500 },
    { Model: ClothSubType, label: 'sub types', min: 300, max: 1500 },
    { Model: EmbroideryMaster, label: 'embroidery', min: 100, max: 800 },
    { Model: MakkhiMaster, label: 'makkhi', min: 50, max: 500 }
]);

const BATCH_SIZE = 500;
const STEP = 10;

// A multiple of STEP from min to max, both included.
const randomPrice = (min, max) => {
    try {
        const steps = Math.floor((max - min) / STEP);
        return min + Math.floor(Math.random() * (steps + 1)) * STEP;
    } catch (err) {
        throw err;
    }
};

const fillModel = async ({ Model, label, min, max }) => {
    try {
        const filter = { status: { $in: LIVE_STATUSES }, price: null };
        const cursor = Model.find(filter, { _id: 1 }).lean().cursor({ batchSize: BATCH_SIZE });

        let batch = [];
        let updated = 0;
        const flush = async () => {
            try {
                if (!batch.length) return;
                // price: null again in the filter - a price typed meanwhile wins.
                const result = await Model.bulkWrite(batch, { ordered: false });
                updated += result.modifiedCount;
                batch = [];
            } catch (err) {
                throw err;
            }
        };

        for await (const doc of cursor) {
            batch.push({
                updateOne: {
                    filter: { _id: doc._id, price: null },
                    update: { $set: { price: randomPrice(min, max) } }
                }
            });
            if (batch.length >= BATCH_SIZE) await flush();
        }
        await flush();
        return `${label}: ${updated} priced (${min}-${max})`;
    } catch (err) {
        throw err;
    }
};

runSeed('addPrices', async () => {
    try {
        const lines = [];
        for (const target of TARGETS) lines.push(await fillModel(target));
        return { message: lines.join('; ') };
    } catch (err) {
        throw err;
    }
});
